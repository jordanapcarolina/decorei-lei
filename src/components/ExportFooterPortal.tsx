import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ExportFooterPortalProps {
  children: ReactNode;
}

export function ExportFooterPortal({
  children
}: ExportFooterPortalProps) {

  const [target, setTarget] =
    useState<HTMLElement | null>(null);

  useEffect(() => {

    const locate = () => {

      const next = document.getElementById(
        'exp-footer-module-actions'
      );

      setTarget(current =>
        current === next ? current : next
      );
    };

    locate();

    const observer = new MutationObserver(locate);

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    return () => observer.disconnect();

  }, []);

  if (!target) return null;

  return createPortal(
    <div
      className="exp-footer-specific-actions"
      onClick={event => {

        if (
          event.target instanceof Element &&
          event.target.closest('button:not(:disabled)')
        ) {
          target.closest('details')
            ?.removeAttribute('open');
        }

      }}
    >
      {children}
    </div>,
    target
  );
}