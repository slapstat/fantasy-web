/** A class to add, or nothing (`false`, `null`, `undefined`, `''`) where a condition is false. */
export type ClassName = string | false | null | undefined;

/**
 * The `className` of an element styled by a CSS Module, written with the class names of the
 * Angular template it was ported from: `cx('nav-menu-item', active && 'active')`.
 *
 * Each name a module defines comes out twice, as written and as the module scoped it, so the
 * module's rules reach only this component (as Angular's emulated encapsulation did) while the
 * element keeps the class Angular gave it: the global stylesheet, the e2e suites and a reader of
 * the DOM find the same classes on either app's page. A name the module does not define (`btn`,
 * from `src/styles.css`) is passed through as it is.
 *
 * A component Angular gave several stylesheets (`styleUrls`) takes their modules in the same
 * order, and a name gets the scoped name of each module that defines it.
 */
export function moduleClasses(
  ...modules: readonly Readonly<Record<string, string>>[]
): (...names: readonly ClassName[]) => string {
  return (...names) => {
    const classes: string[] = [];
    for (const name of names) {
      if (!name) {
        continue;
      }
      for (const single of name.split(' ')) {
        if (single === '') {
          continue;
        }
        classes.push(single);
        for (const styles of modules) {
          const scoped = styles[single];
          if (scoped && scoped !== single) {
            classes.push(scoped);
          }
        }
      }
    }
    return [...new Set(classes)].join(' ');
  };
}
