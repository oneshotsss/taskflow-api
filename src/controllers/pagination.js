// List endpoints answer with a JSON array (unchanged contract) and, when there
// is more, a `Link: <...?limit=N&after=ID>; rel="next"` header (RFC 8288),
// the same style as the GitHub API. No header = this was the last page.
const { URLSearchParams } = require('node:url');

const sendPage = (req, res, page) => {
  if (page.nextAfter !== null) {
    const query = new URLSearchParams({ limit: String(page.limit), after: String(page.nextAfter) });
    res.set('Link', `<${req.baseUrl}?${query}>; rel="next"`);
  }
  res.status(200).json(page.items);
};

module.exports = { sendPage };
