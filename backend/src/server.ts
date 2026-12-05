import "dotenv/config";
import { createServer } from "node:http";
import { app } from "./app.js";
import { startMediaRetentionJob } from "./services/media-retention.js";

const port = Number(process.env.PORT ?? 4000);
const server = createServer(app);

server.listen(port, "0.0.0.0", () => {
  console.log(`PharmaRadar API disponible sur le port ${port}.`);
});

startMediaRetentionJob();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close((error) => {
      if (error) {
        console.error("Arrêt du serveur impossible.", error);
        process.exitCode = 1;
      }
    });
  });
}
