import type { ComponentProps, CSSProperties } from "react"

import { cn } from "@/lib/utils"
import styles from "./case-calibration-panel.module.css"

/** The ruler of the calibration. Its labels are evenly spaced from one end to the other. */
function RulerSlider({ progress, labels, unset = false, className, rulerClassName, ...input }: Omit<ComponentProps<"input">, "type"> & {
  progress: number; labels: readonly string[]; unset?: boolean; rulerClassName?: string
}) {
  return <div className={rulerClassName} style={{ "--ruler-progress": `${progress}%` } as CSSProperties}>
    <div className={styles.ruler}>
      <div aria-hidden="true" className={styles.rulerTrack}><div className={styles.rulerFill} /></div>
      <input {...input} type="range" className={cn(styles.rulerInput, unset && styles.rulerUnset, className)} />
    </div>
    <div aria-hidden="true" className={styles.rulerTicks}>{labels.map(label => <span key={label}>{label}</span>)}</div>
  </div>
}

export { RulerSlider }
