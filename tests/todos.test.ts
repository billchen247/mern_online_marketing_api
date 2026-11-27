import assert from "node:assert/strict";
import { once } from "node:events";
import { mock, test } from "node:test";

process.env.JWT_SECRET = "unit-test-secret-with-at-least-32-bytes";

const { createApp } = await import("../src/app.js");
const { signToken } = await import("../src/auth/crypto.js");
const { TodoModel } = await import("../src/models/Todo.js");

test("GET /api/todos returns only todos owned by the authenticated user", async () => {
    const userId = "507f1f77bcf86cd799439011";
    const otherUserId = "507f1f77bcf86cd799439012";
    const todos = [
        { id: "owned-todo", ownerId: userId, title: "Owned todo", completed: false },
        { id: "other-todo", ownerId: otherUserId, title: "Other user's todo", completed: false },
    ];
    let queryFilter: Record<string, unknown> | undefined;

    mock.method(TodoModel, "find", (filter: Record<string, unknown>) => {
        queryFilter = filter;
        return {
            sort: () => ({
                exec: async () => todos.filter((todo) => todo.ownerId === filter.ownerId),
            }),
        };
    });

    const server = createApp().listen(0);
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");

    try {
        const response = await fetch(`http://127.0.0.1:${address.port}/api/todos`, {
            headers: {
                "X-Auth-Token": signToken(userId, "owner@example.com", "user"),
            },
        });

        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), [todos[0]]);
        assert.deepEqual(queryFilter, { ownerId: userId });
    } finally {
        mock.restoreAll();
        await new Promise<void>((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
});
