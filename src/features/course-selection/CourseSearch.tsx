import { Check, Search } from 'lucide-react';
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Course } from '@/engine';
import { formatCourseCode, searchCourses, type CourseIndex } from '@/data/catalog/search';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/cn';

const RESULT_LIMIT = 12;

/**
 * Course search as an ARIA 1.2 combobox: arrow keys move through results, Enter adds, Escape
 * clears. Focus stays in the input so several courses can be added in a row.
 */
export function CourseSearch({
  index,
  selectedCodes,
  onAdd,
  disabled,
}: {
  index: CourseIndex | null;
  selectedCodes: ReadonlySet<string>;
  onAdd: (course: Course) => void;
  disabled?: boolean;
}) {
  const { t, tn } = useI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const deferredQuery = useDeferredValue(query);

  const results = useMemo(
    () => (index ? searchCourses(index, deferredQuery, RESULT_LIMIT) : []),
    [index, deferredQuery],
  );
  const showList = open && query.trim().length > 0;
  const activeIndex = Math.min(active, Math.max(0, results.length - 1));

  // "/" focuses search from anywhere, as in many productivity tools.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]');
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const choose = (course: Course | undefined) => {
    if (!course || selectedCodes.has(course.code)) return;
    onAdd(course);
    setQuery('');
    setActive(0);
  };

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t('courses.searchLabel')}
      </label>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3"
      />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="search"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results.length > 0 ? `${listId}-${activeIndex}` : undefined}
        placeholder={t('courses.searchPlaceholder')}
        value={query}
        maxLength={100}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            choose(results[activeIndex]);
          } else if (e.key === 'Escape') {
            setQuery('');
          }
        }}
        className="h-9 w-full rounded-md border border-line-strong bg-surface pr-12 pl-8 text-base text-ink placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-focus [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-2xs text-ink-3 sm:block">
        /
      </kbd>
      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('courses.searchLabel')}
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 scrollbar-thin overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-pop"
        >
          {results.length === 0 ? (
            <li className="px-2 py-3 text-sm text-ink-3">
              {t('courses.noMatches', { query: query.trim() })}
            </li>
          ) : (
            results.map((course, i) => {
              const added = selectedCodes.has(course.code);
              return (
                <li
                  key={course.code}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === activeIndex}
                  aria-disabled={added}
                  // mousedown (not click) so the input's blur does not close the list first.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(course);
                  }}
                  onMouseMove={() => setActive(i)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5',
                    i === activeIndex && 'bg-surface-2',
                    added && 'cursor-default',
                  )}
                >
                  <span className="tabular w-[4.75rem] shrink-0 font-condensed font-semibold text-ink">
                    {formatCourseCode(course.code)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink-2">{course.title}</span>
                  {added ? (
                    <span className="inline-flex items-center gap-1 text-xs text-ink-3">
                      <Check aria-hidden className="size-3.5" />
                      {t('courses.alreadyAdded')}
                    </span>
                  ) : (
                    course.credits !== null && (
                      <span className="tabular text-xs text-ink-3">
                        {tn('courses.credits', course.credits)}
                      </span>
                    )
                  )}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
