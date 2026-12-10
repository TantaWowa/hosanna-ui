/**
 * Checks if an element is visible within its scroll container
 * @param element - HTMLElement to check
 * @returns true if element is at least partially visible in its scroll container
 */

export function isElementInViewport(element: HTMLElement): boolean {
  const scrollContainer = element.closest('.overflow-y-auto') as HTMLElement;

  if (!scrollContainer) {
    return true; 
  }

  const elementPositionRect = element.getBoundingClientRect();
  const containerPositionRect = scrollContainer.getBoundingClientRect();

  const elementTopCalc = elementPositionRect.top - containerPositionRect.top;
  const elementBottomCalc = elementPositionRect.bottom - containerPositionRect.top;

  const containerVisibleHeight = scrollContainer.clientHeight;
  const isElementVisible = elementBottomCalc > 0 && elementTopCalc < containerVisibleHeight;

  return isElementVisible;
}
