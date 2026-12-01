// xres-pid.js — resolve local client PID for an X11 window via X-Resource v1.2 (XResQueryClientIds)
const resExt = require('x11/lib/ext/res');

let cachedResExt = null;
let cachedRawClient = null;

function getXResExtension(rawX) {
  return new Promise((resolve, reject) => {
    if (!rawX) return reject(new Error('rawX client is required'));
    if (cachedResExt && cachedRawClient === rawX) {
      return resolve(cachedResExt);
    }
    resExt.requireExt({ client: rawX }, (err, ext) => {
      if (err || !ext) return reject(err || new Error('X-Resource extension unavailable'));
      ext.QueryVersion(1, 2, (verErr) => {
        if (verErr) return reject(verErr);
        cachedResExt = ext;
        cachedRawClient = rawX;
        resolve(ext);
      });
    });
  });
}

async function queryLocalClientPid(rawX, winId) {
  if (!rawX || !winId) return null;
  try {
    const ext = await getXResExtension(rawX);
    return await new Promise((resolve) => {
      ext.QueryClientIds(
        [{ client: winId >>> 0, mask: ext.ClientIdMask.LocalClientPID }],
        (err, ids) => {
          if (err || !Array.isArray(ids)) return resolve(null);
          for (const entry of ids) {
            if ((entry.mask & ext.ClientIdMask.LocalClientPID) && Array.isArray(entry.value) && entry.value.length > 0) {
              const pid = entry.value[0];
              if (pid > 0) return resolve(pid);
            }
          }
          resolve(null);
        }
      );
    });
  } catch (_) {
    return null;
  }
}

module.exports = {
  queryLocalClientPid,
};
