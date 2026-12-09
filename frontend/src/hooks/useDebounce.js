import { useEffect, useState } from 'react';

/**
 * Debounce a value. Updates after `delay` ms of no changes.
 * @param {T} value
 * @param {number} delay - Delay in ms
 * @returns {T}
 */
export function useDebounce(value, delay) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debouncedValue;
}
