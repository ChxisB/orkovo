import { useState } from 'react'
import type { Permissions } from '@/lib/api'

/** The pick of Auto or Manual for something new. Another project drops it, so the setting of that one counts. */
export function usePermissionPick(project: string) {
  const [pick, setPick] = useState<{ project: string; value: Permissions }>()
  if (pick && pick.project !== project) setPick(undefined)
  return [pick?.project === project ? pick.value : undefined, (value: Permissions) => setPick({ project, value })] as const
}
