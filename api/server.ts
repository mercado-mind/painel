import app from "../server/src/index.js";

// Bridge health check
app.get("/api/bridge-status", (req: any, res: any) => {
  res.json({ 
    status: "ok", 
    message: "Bridge is active at api/server.ts",
    timestamp: new Date().toISOString()
  });
});

export default app;
