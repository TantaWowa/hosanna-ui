/** A generated Category.Command value from @hs-generated-async/AsyncManagerCommands. */
export type TaskName = `${string}.${string}`;

export interface TaskRequest<Result> {
  readonly promise: PromiseLike<Result>;
  /** Reject the pending request and notify its Task. Already-settled requests are unchanged. */
  cancel(): void;
}

export type TaskCommand<Input, Result> = (args: Input) => TaskRequest<Result>;

/** Dispatch into a named app pool. Disposal cancels only this owner's requests. */
export declare function useTask(taskId?: string): <Result>(name: TaskName, args?: unknown) => TaskRequest<Result>;

/** Bind one generated command to its input and result types. */
export declare function useCommand<Input, Result>(name: TaskName, taskId?: string): TaskCommand<Input, Result>;

export interface TaskResource<Result> {
  (): Result | undefined;
  readonly loading: boolean;
  readonly state: 'unresolved' | 'pending' | 'ready' | 'refreshing' | 'errored';
  readonly error: unknown;
  readonly latest: Result | undefined;
}

/** A false or undefined source pauses loading. Replacement and disposal cancel the current request. */
export declare function createTaskResource<Input, Result>(
  source: () => Input | false | undefined, command: TaskCommand<Input, Result>,
): [TaskResource<Result>, { refetch(): void }];
export declare function createTaskResource<Input, Result>(
  source: () => Input | false | undefined, name: TaskName, taskId?: string,
): [TaskResource<Result>, { refetch(): void }];
