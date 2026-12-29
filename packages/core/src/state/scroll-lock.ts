interface PageLock {
  /** The locks holding this page: tours that overlap share one. */
  holders: number;
  readonly overflow: string;
  readonly paddingRight: string;
}

const PAGE_LOCKS = new WeakMap<Document, PageLock>();

/**
 * Locks page scroll on `document.body` while a tour is active, compensating
 * for the scrollbar's width so hiding it does not shift the layout.
 *
 * Mirrors the setup/teardown shape of {@link "./focus-guard".FocusGuard}:
 * `activate` captures and overrides the body's inline scroll-affecting
 * styles, `deactivate` restores exactly what was there before, once no other
 * tour holds the page.
 */
export class ScrollLock {
  private document: Document | null = null;

  activate(document: Document | null | undefined): void {
    if (this.document || !document) return;
    const body = document.body;
    if (!body?.style) return;

    this.document = document;
    const held = PAGE_LOCKS.get(document);
    if (held) {
      held.holders += 1;
      return;
    }
    const { overflow, paddingRight } = body.style;
    PAGE_LOCKS.set(document, { holders: 1, overflow, paddingRight });

    body.style.overflow = "hidden";
    const scrollbarWidth = this.scrollbarWidth(document);
    if (scrollbarWidth > 0) {
      const currentPaddingRight = this.computedPaddingRight(document, body);
      body.style.paddingRight = `${currentPaddingRight + scrollbarWidth}px`;
    }
  }

  deactivate(): void {
    const document = this.document;
    this.document = null;
    const lock = document && PAGE_LOCKS.get(document);
    if (!lock || --lock.holders > 0) return;
    PAGE_LOCKS.delete(document);
    const { body } = document;
    if (!body?.style) return;

    body.style.overflow = lock.overflow;
    body.style.paddingRight = lock.paddingRight;
  }

  private scrollbarWidth(document: Document): number {
    const view = document.defaultView;
    const documentElement = document.documentElement;
    if (!view || !documentElement) return 0;
    const width = view.innerWidth - documentElement.clientWidth;
    return Number.isFinite(width) && width > 0 ? width : 0;
  }

  private computedPaddingRight(document: Document, body: HTMLElement): number {
    const view = document.defaultView;
    if (typeof view?.getComputedStyle !== "function") return 0;
    const value = Number.parseFloat(view.getComputedStyle(body).paddingRight || "0");
    return Number.isFinite(value) ? value : 0;
  }
}
