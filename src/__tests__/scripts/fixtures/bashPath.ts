import fs from 'fs'

const GIT_BASH_CANDIDATES = [
    'C:/Program Files/Git/bin/bash.exe',
    'C:/Program Files (x86)/Git/bin/bash.exe'
]

// On Windows a bare `bash` can be WSL's, which cannot read `C:/...` paths or the
// Windows temp dir, so the script tests use Git Bash there. Elsewhere `bash` is right.
export const bashPath = (): string => {
    if (process.platform !== 'win32') return 'bash'

    return GIT_BASH_CANDIDATES.find(fs.existsSync) ?? 'bash'
}
