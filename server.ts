import index from "./index.html";
import v1 from "./v1/index.html";
import v2 from "./v2/index.html";

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  routes: { "/": index, "/v1": v1, "/v1/": v1, "/v2": v2, "/v2/": v2 },
  development: process.env.NODE_ENV !== "production",
  fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`PERCEPTRON is ready for takeoff: ${server.url}`);
