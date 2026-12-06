const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function worker(clients) {
  const handlers = new Map();
  const notifications = [];
  const self = {
    addEventListener: (name, listener) => handlers.set(name, listener),
    clients: { matchAll: async () => clients },
    registration: { showNotification: async (...args) => notifications.push(args) },
  };
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), { self, URL });
  return {
    notifications,
    push(payload) {
      let result;
      handlers.get("push")({
        data: { json: () => payload },
        waitUntil: (promise) => { result = promise; },
      });
      return result;
    },
  };
}

const payload = {
  title: "Ders hakkı bitti",
  targetPath: "/ogrenciler/ogrenci?bildirim=yenileme",
  foregroundCard: true,
};

test("a focused staff screen refreshes the in-app card without showing a native banner", async () => {
  const messages = [];
  const app = worker([{
    url: "https://sprint.test/",
    visibilityState: "visible",
    focused: true,
    postMessage: (message) => messages.push(message.type),
  }]);
  await app.push(payload);
  assert.deepEqual(messages, ["sprintos-notification-refresh"]);
  assert.equal(app.notifications.length, 0);
});

test("a push still shows with no app window and preserves the exact student link", async () => {
  const app = worker([]);
  await app.push(payload);
  assert.equal(app.notifications.length, 1);
  assert.equal(app.notifications[0][0], payload.title);
  assert.equal(app.notifications[0][1].data.targetPath, payload.targetPath);
});
