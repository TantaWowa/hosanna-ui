import * as vscode from 'vscode';

/**
 * Cache for parsed JSON trees to avoid re-parsing the same document multiple times.
 * This is critical for performance on large JSON files where multiple providers
 * (completion, hover, definition) might parse the same document.
 * 
 * Features:
 * - Async parsing to avoid blocking the extension host
 * - Debouncing to avoid parsing on every keystroke
 * - Interruptible parsing (can be cancelled and restarted)
 */
class JsonParseCache {
  private cache: Map<string, { tree: any; text: string; version: number }> = new Map();
  private readonly MAX_CACHE_SIZE = 10; // Limit cache size to prevent memory issues
  private pendingParses: Map<string, Promise<{ tree: any; text: string } | null>> = new Map();
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map();
  private readonly DEBOUNCE_MS = 150; // Wait 150ms after last request before parsing

  /**
   * Trigger background parsing when document changes (debounced, fully async).
   * This ensures the cache is ready before completion requests arrive.
   * This function is non-blocking - all work happens asynchronously.
   */
  triggerBackgroundParse(document: vscode.TextDocument): void {
    // Use setImmediate to ensure this is fully async and doesn't block the event loop
    setImmediate(() => {
      const key = document.uri.toString();
      const cached = this.cache.get(key);

      // If cache is already valid, no need to parse
      if (cached && cached.version === document.version) {
        return;
      }

      // DON'T clear cache here - let it be invalidated naturally when new parse completes
      // Clearing cache here causes cache misses and forces re-parsing
      // The new parse will overwrite the cache with the correct version

      // If there's already a pending parse, don't start another
      if (this.pendingParses.has(key)) {
        return;
      }

      // Clear existing debounce timer
      const existingTimer = this.debounceTimers.get(key);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      // Set up debounced background parse
      const timer = setTimeout(async () => {
        this.debounceTimers.delete(key);
        
        // Double-check document is still valid
        if (document.isClosed) {
          return;
        }
        
        // Check if cache became valid while waiting (another parse might have completed)
        const cachedNow = this.cache.get(key);
        if (cachedNow && cachedNow.version === document.version) {
          return; // Already cached
        }

        // Check again if there's a pending parse (might have been started by completion request)
        if (this.pendingParses.has(key)) {
          return; // Let the existing parse handle it
        }

        // Start background parse (no cancellation token - let it complete)
        // This is fully async and won't block
        const parsePromise = this.parseDocument(document);
        this.pendingParses.set(key, parsePromise);

        try {
          await parsePromise;
        } catch (error) {
          // Ignore errors in background parse
        } finally {
          this.pendingParses.delete(key);
        }
      }, this.DEBOUNCE_MS);

      this.debounceTimers.set(key, timer);
    });
  }

  /**
   * Get or parse the JSON tree for a document (async).
   * Returns the parsed tree and text, or null if parsing fails.
   * 
   * - If cache is valid, returns immediately
   * - If a parse is already in progress, awaits that parse
   * - Otherwise starts a new parse immediately (for completion requests)
   */
  async getOrParseAsync(
    document: vscode.TextDocument,
    token?: vscode.CancellationToken
  ): Promise<{ tree: any; text: string } | null> {
    const key = document.uri.toString();
    const cached = this.cache.get(key);

    // Check if cache is valid (same document version)
    if (cached && cached.version === document.version) {
      return { tree: cached.tree, text: cached.text };
    }

    // Check if there's already a pending parse - await it instead of starting new one
    const pending = this.pendingParses.get(key);
    if (pending) {
      // Return the existing promise, but check cancellation
      if (token?.isCancellationRequested) {
        return null;
      }
      try {
        const result = await pending;
        // Double-check cache is still valid after awaiting
        const cachedAfter = this.cache.get(key);
        if (cachedAfter && cachedAfter.version === document.version) {
          return { tree: cachedAfter.tree, text: cachedAfter.text };
        }
        return result;
      } catch {
        return null;
      }
    }

    // No pending parse - start one immediately (for completion requests)
    const parsePromise = this.parseDocument(document, token);
    this.pendingParses.set(key, parsePromise);

    try {
      const result = await parsePromise;
      this.pendingParses.delete(key);
      
      if (!token?.isCancellationRequested) {
        return result;
      } else {
        return null;
      }
    } catch (error) {
      this.pendingParses.delete(key);
      return null;
    }
  }

  /**
   * Parse the document asynchronously (yields to event loop periodically for cancellation checks)
   */
  private async parseDocument(
    document: vscode.TextDocument,
    token?: vscode.CancellationToken
  ): Promise<{ tree: any; text: string } | null> {
    const key = document.uri.toString();

    // Check if document is closed before parsing
    if (document.isClosed) {
      // Clean up if document was closed
      this.pendingParses.delete(key);
      return null;
    }

    // Get configuration for performance settings
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const config = vscode.workspace.getConfiguration('vsc-hosanna-ui.performance', workspaceFolder);
    const enableOptimizations = config.get<boolean>('enableLargeFileOptimizations', true);

    try {
      // Check file size FIRST using fs.stat (async, doesn't block)
      if (enableOptimizations) {
        try {
          const stat = await vscode.workspace.fs.stat(document.uri);
          const fileSizeBytes = stat.size || 0;
          const maxFileSizeMB = config.get<number>('maxFileSizeForParsing', 2);
          
          if (maxFileSizeMB > 0) {
            const MAX_FILE_SIZE = maxFileSizeMB * 1024 * 1024;
            if (fileSizeBytes > MAX_FILE_SIZE) {
              return null;
            }
          }
        } catch {
          // If stat fails, continue (might be unsaved file)
        }
      }

      // Yield to event loop to allow cancellation checks
      await new Promise(resolve => setImmediate(resolve));
      
      if (token?.isCancellationRequested || document.isClosed) {
        return null;
      }

      const { parseTree } = require('jsonc-parser');
      
      // For very large files, getText() can still block. Yield periodically during load.
      // Unfortunately document.getText() is synchronous, but we can at least check cancellation after.
      const text = document.getText();
      
      // Check again after getText() - document might have been closed
      if (document.isClosed) {
        return null;
      }

      // Yield again after loading text (for very large files)
      await new Promise(resolve => setImmediate(resolve));
      
      if (token?.isCancellationRequested) {
        return null;
      }

      // Check size again after loading (in case of very long lines)
      if (enableOptimizations) {
        const maxFileSizeMB = config.get<number>('maxFileSizeForParsing', 2);
        if (maxFileSizeMB > 0) {
          const MAX_FILE_SIZE = maxFileSizeMB * 1024 * 1024;
          if (text.length > MAX_FILE_SIZE) {
            return null;
          }
        }
      }

      const tree = parseTree(text);

      if (!tree) {
        return null;
      }

      // Yield before caching
      await new Promise(resolve => setImmediate(resolve));
      
      if (token?.isCancellationRequested || document.isClosed) {
        return null;
      }

      // Store in cache (with LRU eviction if needed)
      if (this.cache.size >= this.MAX_CACHE_SIZE) {
        // Remove oldest entry (first key)
        const firstKey = this.cache.keys().next().value;
        if (firstKey) {
          this.cache.delete(firstKey);
          // Also clean up any timers/pending parses for evicted entries
          const evictedTimer = this.debounceTimers.get(firstKey);
          if (evictedTimer) {
            clearTimeout(evictedTimer);
            this.debounceTimers.delete(firstKey);
          }
        }
      }

      // Double-check document is still open before caching
      if (!document.isClosed) {
        this.cache.set(key, { tree, text, version: document.version });
        return { tree, text };
      }
      
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Get the JSON tree from cache (synchronous, non-blocking).
   * Returns the parsed tree and text if cached, or null if not available.
   * This is for non-blocking reads - never parses synchronously.
   */
  getOrParse(document: vscode.TextDocument): { tree: any; text: string } | null {
    const key = document.uri.toString();
    const cached = this.cache.get(key);

    // Check if cache is valid (same document version)
    if (cached && cached.version === document.version) {
      return { tree: cached.tree, text: cached.text };
    }

    // Cache not available - return null (caller should handle async parsing if needed)
    // This ensures we never block on synchronous operations
    return null;
  }

  /**
   * Clear cache, timers, and pending parses for a specific document (e.g., when it's closed)
   */
  clear(document: vscode.TextDocument): void {
    const key = document.uri.toString();
    this.cache.delete(key);
    
    // Clear any pending debounce timer
    const timer = this.debounceTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      this.debounceTimers.delete(key);
    }
    
    // Remove pending parse entry - the parse will check document.isClosed and return null
    // This prevents the pendingParses map from growing indefinitely
    this.pendingParses.delete(key);
  }

  /**
   * Clear all cached entries, timers, and pending parses
   */
  clearAll(): void {
    // Clear all timers
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    
    // Clear cache
    this.cache.clear();
    
    // Note: Don't clear pendingParses - let them complete naturally
    // They'll fail gracefully if documents are closed
  }

  /**
   * Get statistics for debugging (number of cached entries, pending parses, active timers)
   */
  getStats(): { cacheSize: number; pendingParses: number; activeTimers: number } {
    return {
      cacheSize: this.cache.size,
      pendingParses: this.pendingParses.size,
      activeTimers: this.debounceTimers.size
    };
  }
}

// Singleton instance
export const jsonParseCache = new JsonParseCache();
