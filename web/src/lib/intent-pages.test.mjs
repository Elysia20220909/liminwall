import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addOlderPage,
  MAX_CATCH_UP_PAGES,
  NO_INTENT_PAGES,
  olderIntentsCursor,
  syncIntentPages,
} from "./intent-pages.ts";

const PAGE = 300;

// [1, 2, 3, 7] -> ["1..3", "7..7"], so that a failure shows which workers are missing.
function rangesOf(ids) {
  const ranges = [];
  for (const id of [...ids].sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last && last[1] === id - 1) last[1] = id;
    else ranges.push([id, id]);
  }
  return ranges.map((range) => range.join(".."));
}

// A task served like GET /exploration/intents: newest first, one page at a time.
function makeTask(count) {
  const states = new Map();
  let nextId = 1;
  const task = {
    requests: [],
    create(added) {
      for (let i = 0; i < added; i++) states.set(nextId++, "done");
    },
    setState: (id, state) => states.set(id, state),
    delete: (id) => states.delete(id),
    async fetchPage(before) {
      task.requests.push(before);
      const ids = [...states.keys()].filter((id) => before === 0 || id < before).sort((a, b) => b - a);
      const items = ids.slice(0, PAGE).map((id) => ({ id: String(id), state: states.get(id) }));
      return { items, hasMore: ids.length > PAGE };
    },
  };
  task.create(count);
  return task;
}

// The worker list of the task page, driven the way useSessionStream drives it.
function makeList(task) {
  const list = {
    pages: NO_INTENT_PAGES,
    update(change) {
      list.pages = change(list.pages);
      return list.pages;
    },
    poll: (isActive = () => true) => syncIntentPages({ fetchPage: task.fetchPage, update: list.update, isActive }),
    async loadOlder() {
      const before = olderIntentsCursor(list.pages);
      const page = await task.fetchPage(before);
      list.update((pages) => addOlderPage(pages, before, page));
    },
    // A worker in both parts is shown as in the newest page.
    shown: () => new Map([...list.pages.older, ...list.pages.first].map((row) => [Number(row.id), row.state])),
    ranges: () => rangesOf(list.shown().keys()),
  };
  return list;
}

describe("intent pages", () => {
  it("lists every worker that was created while the tab was hidden", async () => {
    const task = makeTask(300);
    const list = makeList(task);
    await list.poll();

    task.create(700);
    await list.poll();

    assert.deepEqual(list.ranges(), ["1..1000"]);
  });

  it('bounds one catch-up and lets "load older" reach the rest', async () => {
    const task = makeTask(300);
    const list = makeList(task);
    await list.poll();

    task.create(PAGE * (MAX_CATCH_UP_PAGES + 4));
    task.requests.length = 0;
    await list.poll();
    assert.equal(task.requests.length, 1 + MAX_CATCH_UP_PAGES);

    for (let clicks = 0; clicks < 10 && olderIntentsCursor(list.pages) > 0; clicks++) await list.loadOlder();
    assert.deepEqual(list.ranges(), ["1..4500"]);
  });

  it("goes on with an unfinished catch-up at the next poll", async () => {
    const task = makeTask(300);
    const list = makeList(task);
    await list.poll();

    task.create(PAGE * (MAX_CATCH_UP_PAGES + 4));
    await list.poll();
    await list.poll();

    assert.deepEqual(list.ranges(), ["1..4500"]);
  });

  for (const [name, latePage, requests] of [
    ["the newest page", 0, [0]],
    ["a catch-up page", 1701, [0, 1701]],
  ]) {
    it(`drops ${name} when another task was opened meanwhile`, async () => {
      const task = makeTask(300);
      const list = makeList(task);
      await list.poll();
      task.create(1700);
      task.requests.length = 0;

      let active = true;
      const { fetchPage } = task;
      task.fetchPage = async (before) => {
        const page = await fetchPage(before);
        if (before === latePage) {
          active = false;
          list.pages = NO_INTENT_PAGES; // the other task starts with an empty list
        }
        return page;
      };
      await list.poll(() => active);

      assert.deepEqual(task.requests, requests);
      assert.equal(list.pages, NO_INTENT_PAGES);
    });
  }

  it("keeps what a failed catch-up had loaded and continues below it", async () => {
    const task = makeTask(300);
    const list = makeList(task);
    await list.poll();
    task.create(1200);

    const { fetchPage } = task;
    task.fetchPage = async (before) => {
      if (before === 901) throw new Error("connection lost");
      return fetchPage(before);
    };
    await assert.rejects(list.poll(), /connection lost/);
    assert.deepEqual(list.ranges(), ["1..300", "901..1500"]);

    task.fetchPage = fetchPage;
    task.requests.length = 0;
    await list.poll();
    assert.deepEqual(task.requests, [0, 901, 601]);
    assert.deepEqual(list.ranges(), ["1..1500"]);
  });

  it('keeps a gap open when an earlier "load older" answers late', async () => {
    const task = makeTask(1000);
    const list = makeList(task);
    await list.poll();
    const before = olderIntentsCursor(list.pages);
    const latePage = await task.fetchPage(before);

    task.create(PAGE * (MAX_CATCH_UP_PAGES + 4));
    await list.poll();
    list.update((pages) => addOlderPage(pages, before, latePage));
    for (let clicks = 0; clicks < 10 && olderIntentsCursor(list.pages) > 0; clicks++) await list.loadOlder();

    assert.deepEqual(list.ranges(), ["1..5200"]);
  });

  it("asks for one page when a long task is opened", async () => {
    const task = makeTask(5000);
    const list = makeList(task);
    await list.poll();

    assert.deepEqual(task.requests, [0]);
    assert.equal(olderIntentsCursor(list.pages), 4701);
  });

  it("offers no older workers once all of them are loaded", async () => {
    const short = makeList(makeTask(250));
    await short.poll();
    assert.equal(olderIntentsCursor(short.pages), 0);

    const long = makeList(makeTask(700));
    await long.poll();
    await long.loadOlder();
    await long.loadOlder();
    assert.equal(olderIntentsCursor(long.pages), 0);
  });

  it("drops a worker that was deleted on the server", async () => {
    const task = makeTask(1000);
    const list = makeList(task);
    await list.poll();

    task.delete(900);
    await list.poll();

    assert.equal(list.shown().has(900), false);
  });

  for (const [state, id, created] of [
    ["running", 5, 10],
    ["running", 300, 600],
    ["blocked", 300, 600],
  ]) {
    it(`shows that a ${state} worker finished while the tab was hidden and ${created} others came`, async () => {
      const task = makeTask(300);
      task.setState(id, state);
      const list = makeList(task);
      await list.poll();

      task.create(created);
      task.setState(id, "done");
      await list.poll();

      assert.equal(list.shown().get(id), "done");
    });
  }

  it("drops a running worker that was deleted while the tab was hidden", async () => {
    const task = makeTask(300);
    task.setState(300, "running");
    const list = makeList(task);
    await list.poll();

    task.create(600);
    task.delete(300);
    await list.poll();

    assert.equal(list.shown().has(300), false);
  });

  it("adds no older workers to the list when it reads an unfinished one again", async () => {
    const task = makeTask(1000);
    task.setState(705, "blocked");
    const list = makeList(task);
    await list.poll();

    task.create(10);
    await list.poll();

    assert.deepEqual(list.ranges(), ["701..1010"]);
  });

  it("asks for one page when only finished and deleted workers leave it", async () => {
    const task = makeTask(300);
    task.setState(5, "deleted");
    const list = makeList(task);
    await list.poll();

    task.create(10);
    task.requests.length = 0;
    await list.poll();

    assert.deepEqual(task.requests, [0]);
  });

  it("loads every worker again after an answer without any", async () => {
    const task = makeTask(300);
    const list = makeList(task);
    await list.poll();
    task.create(100);
    await list.poll();

    const { fetchPage } = task;
    task.fetchPage = async () => ({ items: [], hasMore: false }); // the server does not know the task just now
    await list.poll();
    task.fetchPage = fetchPage;
    await list.poll();

    assert.deepEqual(list.ranges(), ["1..400"]);
  });

  it("keeps the same list when a poll brings nothing new", async () => {
    const task = makeTask(5000);
    const unchanged = await task.fetchPage(0);
    task.fetchPage = async () => ({ ...unchanged }); // a 304 hands back the remembered rows
    const list = makeList(task);
    await list.poll();
    const before = list.pages;
    await list.poll();

    assert.equal(list.pages, before);
  });
});
