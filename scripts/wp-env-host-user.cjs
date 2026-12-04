// wp-env creates a Linux user from os.userInfo().username. A Windows account
// display name with spaces breaks adduser and leaves Composer without a home.
// This preload only sanitizes the identity seen by the spawned wp-env process.
const os = require("node:os");
const nativeUserInfo = os.userInfo.bind(os);
os.userInfo = (...args) => ({ ...nativeUserInfo(...args), username: "rankrawp" });
