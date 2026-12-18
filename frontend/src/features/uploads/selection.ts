export interface PartSelection {
  selected: boolean;
  title: string;
  // Empty groups keep their source index but cannot be selected.
  groups: (boolean | null)[];
}

export function confirmation(selection: PartSelection[]) {
  const unchanged = selection.every(({ selected, title, groups }) =>
    groups.every(keep => keep === null) || (selected && !title.trim() && !groups.includes(false)),
  );
  if (unchanged) {
    return { confirmed: true };
  }
  const parts = selection.flatMap(({ selected, title, groups }, index) => selected && groups.some(Boolean) ? [{
    index,
    title: title.trim() || undefined,
    group_indices: groups.every(Boolean) ? undefined : groups.flatMap((keep, i) => keep ? [i] : []),
  }] : []);
  return { confirmed: true, parts };
}
