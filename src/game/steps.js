// Long work in small pieces: a generator that yields between them and returns the result. Runs it for about `ms`
// (Infinity = to the end) and says how it stands: { done, value }.
// A step that yields WAIT has nothing to do yet: the rest waits for the next call.
export const WAIT = Symbol('wait');
export function runSteps(steps, ms = Infinity) {
  const end = performance.now() + ms;
  let state;
  do state = steps.next();
  while (!state.done && state.value !== WAIT && performance.now() < end);
  return state;
}
