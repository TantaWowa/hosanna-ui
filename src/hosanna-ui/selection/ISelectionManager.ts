import { HsSelection } from './Selection';

/**
 * Interface for managing selection logic within the application.
 *
 * Provides methods to handle, validate, and manage selections,
 * as well as to cancel any pending selection operations.
 */
export interface ISelectionManager {
  handleSelection(selection: HsSelection): boolean;
  isSelectionValid(selection: HsSelection): boolean;
  cancelPendingSelection(selection: HsSelection | null): void;
  manageSelection(): boolean;
}
