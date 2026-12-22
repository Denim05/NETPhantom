import * as React from "react";

export interface DeviceSelectionControllerProps {
  onClearSelection: () => void;
}

/**
 * Handles keyboard Escape deselection and pointer cursor hygiene for the 3D scene.
 */
export function DeviceSelectionController({
  onClearSelection,
}: DeviceSelectionControllerProps) {
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClearSelection();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.cursor = "auto";
    };
  }, [onClearSelection]);

  return null;
}
