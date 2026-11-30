
export const unknownEndpoint = (req, res, _next) => {
    return res.status(404).send('<h1>Page not found<h1>\n<p>Please check the url and try again</p>')
}
