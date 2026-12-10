import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';


/**
 * Interface representing a queued interaction.
 */
export interface ICollectionInteraction {
  type: CollectionViewInteractionType;
  key?: Key;  // Optional - present for press/longPress, may be absent for jump/animateTo
}

export enum CollectionViewInteractionType {
  press = 'press',
  longPress = 'longPress',
  animation = 'animation',
  jump = 'jump',
}

/**
 * Tracks the current interaction state of a CollectionView.
 * Maintains information about how interactions started, current targets, and animation state.
 */
export class CollectionViewInteractions {
  /** How the interaction started */
  initializationType: CollectionViewInteractionType = CollectionViewInteractionType.press;

  /** Starting row/item indices [rowIndex, itemIndex] */
  startIndex: [number, number] = [-1, -1];

  /** Original target when interaction started [rowIndex, itemIndex] */
  originalTargetIndex: [number, number] = [-1, -1];

  /** Timestamp of last interaction update (in milliseconds, relative to animation start) */
  lastTime: roLongInteger = 0 as roLongInteger;

  /** Whether the list is currently animating to the target index */
  isListAnimatingToTargetIndex: boolean = false;

  /** Most recent interaction type */
  lastInteractionType: CollectionViewInteractionType = CollectionViewInteractionType.press;

  /** Count of rapid presses in the same direction (for accumulation) */
  accumulatedPresses: number = 0;

  /** Direction of current interaction (1 for down/right, -1 for up/left) */
  direction: number = 1;

  /** Maximum time window (in milliseconds) to consider presses as rapid taps */
  private readonly rapidTapWindow = 300;

  /** Flag indicating if an animation is currently in progress */
  isInteracting: boolean = false;

  /** Queue of pending interactions */
  nextActions: ICollectionInteraction[] = [];

  /**
   * Resets the interaction state to initial values.
   */
  reset(): void {
    this.initializationType = CollectionViewInteractionType.press;
    this.startIndex = [-1, -1];
    this.originalTargetIndex = [-1, -1];
    this.lastTime = 0 as roLongInteger;
    this.isListAnimatingToTargetIndex = false;
    this.lastInteractionType = CollectionViewInteractionType.press;
    this.accumulatedPresses = 0;
    this.direction = 1;
    this.isInteracting = false;
    this.nextActions = [];
  }

  /**
   * Derives direction from a Key.
   * @param key - The key to derive direction from.
   * @returns Direction value: 1 for down/right, -1 for up/left, 0 if unknown.
   */
  private getDirectionFromKey(key?: Key): number {
    if (!key) return 0;
    if (key === Key.Down || key === Key.Right) return 1;
    if (key === Key.Up || key === Key.Left) return -1;
    return 0;
  }

  /**
   * Adds an interaction to the queue or starts a new interaction.
   * @param interaction - The interaction to add.
   */
  addInteraction(interaction: ICollectionInteraction): void {
    const currentTime = HsDate.now() as roLongInteger;
    const interactionDirection = this.getDirectionFromKey(interaction.key);
    const isLongPress = interaction.type === CollectionViewInteractionType.longPress;

    console.debug('[CollectionViewInteractions] Adding interaction:', interaction, `# pending interactions ${this.nextActions.length}`);

    if (!this.isInteracting) {
      // Starting a new interaction
      this.isInteracting = true;

      // Log interaction details
      console.debug('[CollectionViewInteractions] Starting new interaction:', {
        type: interaction.type,
        lastInteractionType: this.lastInteractionType,
        time: currentTime,
        direction: interactionDirection,
        isLongPress: isLongPress,
        key: interaction.key
      });

      // Update state tracking
      if (interaction.type === CollectionViewInteractionType.longPress) {
        this.initializationType = CollectionViewInteractionType.longPress;
        this.lastInteractionType = CollectionViewInteractionType.longPress;
        this.accumulatedPresses = 0;
      } else if (interaction.type === CollectionViewInteractionType.press) {
        this.initializationType = CollectionViewInteractionType.press;
        this.lastInteractionType = CollectionViewInteractionType.press;
        this.accumulatedPresses = 1;
      } else if (interaction.type === CollectionViewInteractionType.jump) {
        this.initializationType = CollectionViewInteractionType.jump;
        this.lastInteractionType = CollectionViewInteractionType.jump;
        this.accumulatedPresses = 0;
      } else if (interaction.type === CollectionViewInteractionType.animation) {
        this.initializationType = CollectionViewInteractionType.animation;
        this.lastInteractionType = CollectionViewInteractionType.animation;
        this.accumulatedPresses = 0;
      }

      this.direction = interactionDirection;
      this.lastTime = currentTime;
    } else {
      // Already interacting - queue or replace based on type
      if (interaction.type === CollectionViewInteractionType.longPress) {
        // Long press clears queue and replaces
        this.nextActions = [interaction];
        console.debug('[CollectionViewInteractions] Long press: cleared queue and added interaction');
      } else if (interaction.type === CollectionViewInteractionType.press) {
        // Check direction
        if (interactionDirection === this.direction && interactionDirection !== 0) {
          // Same direction - add to queue
          this.nextActions.push(interaction);
          console.debug('[CollectionViewInteractions] Same direction press: added to queue, queue length:', this.nextActions.length);
        } else {
          // Different direction - clear queue and add
          this.nextActions = [interaction];
          this.direction = interactionDirection;
          console.debug('[CollectionViewInteractions] Different direction press: cleared queue and added interaction');
        }
      } else if (interaction.type === CollectionViewInteractionType.jump || interaction.type === CollectionViewInteractionType.animation) {
        // API-initiated - clear queue and add
        this.nextActions = [interaction];
        console.debug('[CollectionViewInteractions] API-initiated interaction: cleared queue and added interaction');
      }
    }
  }

  /**
   * Pops the next interaction from the queue.
   * @returns The next interaction, or undefined if queue is empty.
   */
  popInteraction(): ICollectionInteraction | undefined {
    if (this.nextActions.length === 0) {
      return undefined;
    }

    const nextInteraction = this.nextActions.shift();
    // Don't set isInteracting = false here - let the caller decide after checking if animation started
    // This prevents setting isInteracting = false prematurely when a replayed interaction will start a new animation
    return nextInteraction;
  }

  /**
   * Updates the interaction state for a new key press.
   * @param direction - The direction of the press (1 for down/right, -1 for up/left).
   * @param isLongPress - Whether this is a long press.
   * @param currentTime - Current time for rapid tap detection (in milliseconds).
   */
  updateForPress(direction: number, isLongPress: boolean, currentTime: roLongInteger = 0 as roLongInteger): void {
    const timeSinceLastPress = currentTime - this.lastTime;

    if (isLongPress) {
      // Long press resets accumulation
      this.initializationType = CollectionViewInteractionType.longPress;
      this.accumulatedPresses = 0;
      this.lastInteractionType = CollectionViewInteractionType.longPress;
    } else {
      // Check if this is a rapid press in the same direction
      if (this.direction === direction && timeSinceLastPress < this.rapidTapWindow && this.lastInteractionType === CollectionViewInteractionType.press) {
        // Accumulate rapid presses
        this.accumulatedPresses++;
      } else {
        this.accumulatedPresses = 1;
      }
      this.initializationType = CollectionViewInteractionType.press;
      this.lastInteractionType = CollectionViewInteractionType.press;
    }

    this.direction = direction;
    this.lastTime = currentTime;
  }

  /**
   * Updates the interaction state when starting an animation.
   * @param targetIndices - The target row/item indices [rowIndex, itemIndex].
   */
  updateForAnimation(targetIndices: [number, number]): void {
    if (!this.isListAnimatingToTargetIndex) {
      // Starting a new animation - store original target
      this.originalTargetIndex = [targetIndices[0], targetIndices[1]];
      this.startIndex = [targetIndices[0], targetIndices[1]];
    } else {
      // Extending existing animation - update original target if this is first extension
      if (this.originalTargetIndex[0] === this.startIndex[0] && this.originalTargetIndex[1] === this.startIndex[1]) {
        this.originalTargetIndex = [targetIndices[0], targetIndices[1]];
      }
    }

    this.isListAnimatingToTargetIndex = true;
    this.lastInteractionType = CollectionViewInteractionType.animation;
    this.isInteracting = true;
  }

  /**
   * Updates the interaction state when jumping to a position.
   * @param targetIndices - The target row/item indices [rowIndex, itemIndex].
   */
  updateForJump(targetIndices: [number, number]): void {
    this.initializationType = CollectionViewInteractionType.jump;
    this.startIndex = [targetIndices[0], targetIndices[1]];
    this.originalTargetIndex = [targetIndices[0], targetIndices[1]];
    this.isListAnimatingToTargetIndex = false;
    this.lastInteractionType = CollectionViewInteractionType.jump;
    this.accumulatedPresses = 0;
  }

  /**
   * Checks if a press should accumulate with previous presses.
   * @param direction - The direction of the press.
   * @param currentTime - Current time for comparison (in milliseconds).
   * @returns True if the press should accumulate.
   */
  shouldAccumulatePress(direction: number, currentTime: number): boolean {
    if (this.isListAnimatingToTargetIndex && this.direction === direction) {
      const timeSinceLastPress = currentTime - this.lastTime;
      return timeSinceLastPress < this.rapidTapWindow;
    }
    return false;
  }

  /**
   * Calculates extended target indices based on accumulated presses.
   * @param baseTarget - The base target indices [rowIndex, itemIndex].
   * @param direction - The direction to extend (1 for down/right, -1 for up/left).
   * @param getNextValidRowIndex - Function to get the next valid row index in a direction.
   * @param getRowTargetItemIndex - Function to get target item index for a row.
   * @returns Extended target indices [rowIndex, itemIndex].
   */
  getExtendedTargetIndices(
    baseTarget: [number, number],
    direction: number,
    getNextValidRowIndex: (startRowIndex: number, direction: number) => number,
    getRowTargetItemIndex: (rowIndex: number, direction: number) => number
  ): [number, number] {
    // Total rows to move = accumulated presses (at least 1 for current press)
    const rowsToMove = Math.max(1, this.accumulatedPresses);

    let targetRowIndex = baseTarget[0];

    // Move multiple rows based on accumulated presses
    for (let i = 0; i < rowsToMove; i++) {
      const nextRowIndex = getNextValidRowIndex(targetRowIndex, direction);
      if (nextRowIndex === targetRowIndex) {
        // Can't move further, stop here
        break;
      }
      targetRowIndex = nextRowIndex;
    }

    // Get the target item index for the final row
    const targetItemIndex = getRowTargetItemIndex(targetRowIndex, direction);

    return [targetRowIndex, targetItemIndex];
  }
}



