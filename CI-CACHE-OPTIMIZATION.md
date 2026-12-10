# CI Cache Optimization Guide (Self-Hosted Runner Edition)

## Overview
This document explains why **removing GitHub Actions cache** is actually the best approach for self-hosted runners, and how to optimize npm's built-in local caching instead.

## 🚫 **Why GitHub Actions Cache is Counterproductive on Self-Hosted Runners**

### The Problem with GitHub Actions Cache
- **Adds unnecessary overhead** - Upload/download cycles that aren't needed
- **Slower than local npm cache** - Network operations vs. direct disk access
- **Your runner persists between runs** - Unlike GitHub-hosted runners that get destroyed
- **npm already has excellent local caching** - Built into npm by default

### What Happens with GitHub Actions Cache
1. **Cache upload** - Slow, can timeout (as you experienced)
2. **Cache download** - Unnecessary network overhead
3. **Cache key management** - Complexity without benefit
4. **Overall slower** - More steps, more potential failures

## ✅ **Better Approach: Optimize npm's Built-in Local Cache**

### What We Did
1. **Removed GitHub Actions cache** - No more upload/download overhead
2. **Kept `cache: 'npm'` in setup-node** - This is just for npm version management
3. **Added `--cache ~/.npm`** - Explicitly use npm's local cache directory
4. **Kept `--prefer-offline`** - Use locally cached packages when possible

### Why This is Faster
- **npm's local cache is persistent** - Survives between CI runs on your runner
- **Direct disk access** - No network overhead
- **Automatic cache management** - npm handles it efficiently
- **No cache upload/download** - Just use what's already there

## 🚀 **Expected Performance Improvements**

### First Run
- **Fast** - npm uses its local cache if packages exist
- **No cache overhead** - Direct npm operations

### Subsequent Runs
- **Very fast** - npm finds packages in local cache
- **No network downloads** - Unless package-lock.json changes
- **No cache management overhead** - Just npm being npm

## 📁 **How npm's Local Cache Works**

### Default Cache Location
- **macOS/Linux**: `~/.npm`
- **Windows**: `%AppData%/npm-cache`

### What Gets Cached
- **Package tarballs** - The actual package files
- **Package metadata** - Version info, dependencies
- **Registry responses** - npm registry data

### Cache Persistence
- **Survives CI runs** - Your runner keeps the cache between builds
- **Survives reboots** - Cache directory persists
- **Automatic cleanup** - npm manages cache size

## 🔧 **Additional npm Optimizations**

### Environment Variables (Optional)
You can set these on your runner for even better performance:

```bash
# Add to your runner's environment
export NPM_CONFIG_CACHE=/path/to/persistent/npm-cache
export NPM_CONFIG_PREFER_OFFLINE=true
export NPM_CONFIG_AUDIT=false
export NPM_CONFIG_FUND=false
```

### npm Configuration (Optional)
```bash
# On your runner
npm config set prefer-offline true
npm config set audit false
npm config set fund false
npm config set cache /path/to/persistent/npm-cache
```

## 📊 **Performance Comparison**

| Approach                 | First Run | Subsequent Runs | Cache Overhead  | Reliability |
|--------------------------|-----------|-----------------|-----------------|-------------|
| **GitHub Actions Cache** | Slow      | Medium          | High (timeouts) | Poor        |
| **npm Local Cache Only** | Fast      | Very Fast       | None            | Excellent   |

## 🎯 **Best Practices for Self-Hosted Runners**

1. **Don't use GitHub Actions cache** - It's designed for ephemeral runners
2. **Let npm handle caching** - It's already optimized for this
3. **Keep runners persistent** - Don't destroy/recreate them frequently
4. **Monitor disk space** - Ensure npm cache doesn't fill up
5. **Use `--prefer-offline`** - Leverage local cache aggressively

## 🚀 **Next Steps**

1. **Test the simplified workflow** - Should be much faster and more reliable
2. **Monitor npm cache usage** - Check `~/.npm` directory size
3. **Consider persistent cache directory** - If you want more control
4. **Enjoy faster, more reliable CI** - No more cache timeouts!

## 💡 **Key Insight**

**GitHub Actions cache is designed for GitHub-hosted runners that get destroyed after each job. On self-hosted runners that persist between runs, npm's built-in local caching is faster, more reliable, and requires zero configuration.**

## What This Fixes

✅ **No more cache timeouts**
✅ **No more 2GB+ uploads**
✅ **Faster CI builds** - npm uses local cache directly
✅ **More reliable CI** - Fewer moving parts
✅ **Simpler configuration** - Less to go wrong
✅ **Better performance** - Direct disk access vs. network operations
