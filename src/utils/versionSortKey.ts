// `1.47.0` -> 1047000, so versions sort as numbers: as strings `1.10.0` < `1.9.0`.
// Callers pass a version already checked against changelogVersionPattern
export const versionSortKey = (version: string): number => {
    const [major, minor, patch] = version.split('.').map(Number)

    return major * 1_000_000 + minor * 1_000 + patch
}
