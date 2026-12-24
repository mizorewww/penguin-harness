// No window: Electron's utility process with the packed app's server in it, as the shell starts it.
const { app, utilityProcess } = require("electron");
app.setPath("userData", process.env.HOST_USERDATA); app.setActivationPolicy("accessory"); app.dock?.hide();
app.whenReady().then(() => {
  const child = utilityProcess.fork(process.env.HOST_SERVER, [], { serviceName: "penguin-server", stdio: "pipe", env: { ...process.env } });
  child.stdout.pipe(process.stdout); child.stderr.pipe(process.stderr);
  child.on("exit", (code) => { console.log("[host] server ended", code); app.exit(0); });
  process.on("SIGTERM", () => child.kill());
});
app.on("window-all-closed", () => {});
