import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AnimState, ViewJsonAnimator, type IAnimationValues, type IAnimationViewMap } from '@hs-src/hosanna-ui/lib/animation';
import { hsView, useUiResolution } from './bindings';
import type { NavigationTransition, Page, TransitionTransform } from './navigation';

export interface HostedPage extends Page {
  layer?: ISGNGroup;
}

// A page may be a fragment or have its own live opacity and translation.
// Group it only when it first participates in a transition.
function layer(page: HostedPage) {
  if (!page.layer) page.layer = hsView('Group', {}, undefined, () => page.element) as ISGNGroup;
  return page.layer;
}

class PageAnimator extends ViewJsonAnimator {
  constructor(layers: IAnimationViewMap, start: IAnimationValues, finish: IAnimationValues,
    duration: number, private done: () => void) {
    super(layers, start, finish, { duration });
  }

  protected override onCompleted() {
    const done = this.done;
    if (this.completedNaturally) done();
  }
}

function transform(props?: TransitionTransform) {
  return { opacity: props?.opacity ?? 1, translation: props?.translation ?? [0, 0] as [number, number] };
}

function apply(node: ISGNGroup, values: ReturnType<typeof transform>) {
  node.opacity = values.opacity;
  node.translation = values.translation;
}

/** Called after the region has detached the old content and rendered the new page. */
export function animatePages(source: HostedPage, target: HostedPage, transition: NavigationTransition,
  backward: boolean, duration: number, done: () => void) {
  const leaving = layer(source);
  const arriving = layer(target);
  const effect = typeof transition === 'string' ? transition : transition.type;
  const neutral = transform();
  const hidden = transform({ opacity: 0 });
  let enter = hidden;
  let away = hidden;
  if (effect === 'slide') {
    const width = useUiResolution().uiResolution().width;
    enter = transform({ translation: [width, 0] });
    away = transform({ translation: [-0.3 * width, 0] });
  } else if (typeof transition !== 'string' && transition.type === 'custom') {
    enter = transform(transition.enter);
    away = transform(transition.exit);
  }
  const start = backward ? away : enter;
  const finish = backward ? enter : away;
  apply(arriving, start);
  const timeline: { animator?: PageAnimator } = {};
  if (effect === 'fade') {
    // Fade through the background, unlike a crossfade where both pages move together.
    timeline.animator = new PageAnimator({ leaving }, { leaving: neutral }, { leaving: hidden }, duration / 2, () => {
      timeline.animator = new PageAnimator({ arriving }, { arriving: hidden }, { arriving: neutral }, duration / 2, done);
      timeline.animator.start();
    });
  } else {
    timeline.animator = new PageAnimator({ leaving, arriving }, { leaving: neutral, arriving: start },
      { leaving: finish, arriving: neutral }, duration, done);
  }
  timeline.animator.start();
  return {
    layers: backward ? [arriving, leaving] : [leaving, arriving],
    stop: () => {
      if (timeline.animator?.state === AnimState.Running) timeline.animator.stop();
      apply(leaving, neutral);
      apply(arriving, neutral);
    },
  };
}
