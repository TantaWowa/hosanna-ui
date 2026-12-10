/**
 * Author-facing base classes for Roku node-library entry points.
 *
 * A library class extends HsSGNode<TTop> (regular node) or HsSGTask<TTop>
 * (task node) and is marked with `@node('Name', 'Group')` or
 * `@taskNode('Name')`. TTop is the interface describing the generated
 * SceneGraph component's public surface: property signatures become XML
 * <field> entries, method signatures become XML <function> entries.
 *
 * The class reads and writes its public state through `this.top`:
 * - On Roku the generated wrapper assigns `m.top` to `top`.
 * - In the browser simulator the generated mock assigns the emulated node.
 *
 * See docs/roku-component-library.md and
 * docs/proposals/roku-library-publishing.md.
 */
export abstract class HsSGNode<TTop> {
  top!: TTop;
}

export abstract class HsSGTask<TTop> extends HsSGNode<TTop> {
  /**
   * Task entry point — runs on the task thread on Roku, scheduled
   * asynchronously on other platforms when `control` is set to Run.
   *
   * Settlement is exit: return a value (or an HsPromise that resolves to
   * one) and the wrapper writes it to `top.output` (when the top interface
   * declares an output field) and sets `state` to "done".
   */
  abstract run(): unknown;
}
