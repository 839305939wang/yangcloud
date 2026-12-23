import { useCallback, useEffect, useState } from 'react';
import { readReadingSize, writeReadingSize, type ReadingSize } from './readingSize';

/** Applies a reading size for this browser without touching transcript data or the composer draft. */
export function useReadingSize() {
  const [size, setSize] = useState<ReadingSize>(readReadingSize);
  useEffect(() => { writeReadingSize(size); }, [size]);
  const toggleLargeReading = useCallback(() => setSize(current => current === 'large' ? 'standard' : 'large'), []);
  return { largeReading: size === 'large', toggleLargeReading };
}
