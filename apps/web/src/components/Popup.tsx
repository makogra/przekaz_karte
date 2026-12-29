import { useEffect, useRef } from 'react';
import type { ReactElement, ReactNode, RefObject } from 'react';

interface Props {
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Extra class for the panel (e.g. "settings"). */
  panelClass?: string;
}

/**
 * Reusable modal popup. Closes when the area outside the panel is clicked, and
 * shows an icon close button in the top-right corner.
 */
export function Popup({ onClose, title, children, panelClass }: Props): ReactElement {
  const panelRef: RefObject<HTMLDivElement> = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointerDown(e: PointerEvent): void {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClose]);

  return (
    <div className="popup">
      <div className={`popup__panel ${panelClass ?? ''}`} ref={panelRef}>
        <button className="popup__close" onClick={onClose} aria-label="Zamknij">
          <i className="fa-solid fa-xmark" />
        </button>
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}