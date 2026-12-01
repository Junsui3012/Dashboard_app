
export const validateUrl = (url) => {
    try {
        const parsed = new URL(url.trim())
        return parsed.protocol === "http:" || parsed.protocol === "https:"
    }
    catch {
        return false
    }
}
