import { Dispatch, SetStateAction, useCallback, useEffect, useState } from "react";
import { readJson, writeJson } from "../lib/storage";

// Every mounted hook per key, so an update made in one component (e.g. saving a preset from a
// task card) reaches the others instead of being overwritten by their stale copy.
const subscribers = new Map<string, Set<Dispatch<SetStateAction<unknown>>>>();

export function useLocalStorage<T>(
  key: string,
  initialValue: T,
): readonly [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readJson<T>(key) ?? initialValue);

  useEffect(() => {
    writeJson(key, value);
  }, [key, value]);

  useEffect(() => {
    const set = subscribers.get(key) ?? new Set();
    subscribers.set(key, set);
    const subscriber = setValue as Dispatch<SetStateAction<unknown>>;
    set.add(subscriber);
    return () => {
      set.delete(subscriber);
    };
  }, [key]);

  const setShared = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      const set = subscribers.get(key);
      if (set?.size) set.forEach((subscriber) => subscriber(next as SetStateAction<unknown>));
      else setValue(next);
    },
    [key],
  );

  return [value, setShared] as const;
}
