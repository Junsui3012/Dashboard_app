
const validSuffix = {
    's': 1,
    'm': 60,
    'h': 60 * 60,
    'd': 24 * 60 * 60,
    'w': 7 * 24 * 60 * 60,
    'mo': 30 * 24 * 60 * 60,
    'y': 365 * 24 * 60 * 60,
}

/**
 * @param {string} range
 * @returns {number|null}
 */
export const rangeToSeconds = (range) => {
    if (typeof range !== 'string') return null

    const regex = /^(\d+)(mo|[smhdwy])$/i
    const match = range.trim().match(regex)

    if (!match) return null

    const value = Number(match[1])
    const suffix = match[2].toLowerCase()

    return value * validSuffix[suffix]
}
