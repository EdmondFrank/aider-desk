type ReactRuntime = {
  createElement: (...args: unknown[]) => unknown;
  createContext: (...args: unknown[]) => unknown;
};

const getReactRuntime = (): ReactRuntime => {
  const runtime = (globalThis as { __AIDER_DESK_REACT__?: ReactRuntime }).__AIDER_DESK_REACT__;
  if (!runtime) {
    throw new Error('AiderDesk React runtime is not initialized for the react-icons pack bundle');
  }
  return runtime;
};

export const createElement = (...args: unknown[]) => getReactRuntime().createElement(...args);
export const createContext = (...args: unknown[]) => getReactRuntime().createContext(...args);

const ReactShim = { createElement, createContext };
export default ReactShim;
