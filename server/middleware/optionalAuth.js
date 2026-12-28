const requireAuth = require("./requireAuth");

// Like requireAuth, but a guest is allowed through.
// Logged in:  req.user is set, as usual.
// Not logged in (or a bad or expired cookie): req.user stays undefined and the request goes on.
function optionalAuth(req, res, next) {
  let finished = false;
  const goOn = () => {
    if (finished) return;
    finished = true;
    next();
  };

  // A stand-in for `res`. If requireAuth wants to answer 401, it ends up here,
  // and we read that as "this is a guest" and just continue.
  const quietRes = {
    status() {
      return quietRes;
    },
    json: goOn,
    send: goOn,
    end: goOn,
    sendStatus: goOn,
    clearCookie() {
      return quietRes;
    },
    cookie() {
      return quietRes;
    },
    set() {
      return quietRes;
    },
    setHeader() {},
  };

  requireAuth(req, quietRes, goOn);
}

module.exports = optionalAuth;