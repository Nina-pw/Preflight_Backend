import "dotenv/config";
import { dbClient } from "@db/client.js";
import { todoTable, userTable } from "@db/schema.js";
import cors from "cors";
import Debug from "debug";
import { eq, and } from "drizzle-orm";
import { authRouter } from "./routes/auth.ts";
import express, {
  type ErrorRequestHandler,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import morgan from "morgan";
import jwt from "jsonwebtoken";

const debug = Debug("pf-backend");
const JWT_SECRET = process.env.JWT_SECRET || "your_jwt_secret";

// Initialize Express
const app = express();

// Middleware
app.use(morgan("dev"));
app.use(helmet());
app.use(
  cors({
    origin: false, // Disable CORS
  })
);
app.use(express.json());
app.use("/auth", authRouter);

// ================= 🔐 Auth Middleware =================
function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  console.log("🛡️ Authorization header:", authHeader);

  if (!authHeader)
    return res.status(401).json({ message: "Missing authorization header" });

  if (!authHeader.startsWith("Bearer ")) {
    console.log("❌ Invalid auth header format");
    return res.status(401).json({ message: "Invalid authorization header format" });
  }

  const token = authHeader.split(" ")[1];
  if (!token)
    return res.status(401).json({ message: "Invalid authorization header" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    console.log("✅ Token payload:", payload);
    (req as any).user = payload;
    next();
  } catch (err) {
    console.log("❌ JWT verify error:", err);
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// =============== 📥 GET /todo ==================
app.get("/todo", authMiddleware, async (req, res, next) => {
  try {
    const userId = (req as any).user.userId;
    console.log("📥 Fetching todos for userId:", userId);

    const user = await dbClient.query.userTable.findFirst({
      where: eq(userTable.id, userId),
      columns: {
        firstName: true,
        lastName: true,
        email: true,
      },
    });

    if (!user) {
      console.log("❌ User not found");
      return res.status(404).json({ message: "User not found" });
    }

    const results = await dbClient.query.todoTable.findMany({
      where: (todo, { eq }) => eq(todo.userId, userId),
    });

    console.log("📦 Todos:", results);
    res.json({ user, todos: results });
  } catch (err) {
    next(err);
  }
});

// =============== ➕ PUT /todo ==================
app.put("/todo", authMiddleware, async (req, res, next) => {
  try {
    const { title = "", description = "", color = null } = req.body;
    const userId = (req as any).user.userId;

    console.log("📝 Creating todo:", { title, description, color, userId });

    if (!title) throw new Error("Missing title");

    const result = await dbClient
      .insert(todoTable)
      .values({
        title,
        description,
        userId,
        color,
      })
      .returning({
        id: todoTable.id,
        title: todoTable.title,
        description: todoTable.description,
        color: todoTable.color,
      });

    console.log("✅ Inserted todo:", result[0]);
    res.json({ msg: `Insert successfully`, data: result[0] });
  } catch (err) {
    next(err);
  }
});

// =============== ✏️ PATCH /todo ==================
app.patch("/todo", authMiddleware, async (req, res, next) => {
  try {
    const { id, title, description, isDone, color } = req.body;
    const userId = (req as any).user.userId;

    console.log("✏️ Editing todo:", { id, title, description, isDone, color, userId });

    if (!id) throw new Error("Missing id");

    const results = await dbClient.query.todoTable.findMany({
      where: and(eq(todoTable.id, id), eq(todoTable.userId, userId)),
    });

    if (results.length === 0) throw new Error("Invalid id or not your todo");

    const dataToUpdate: any = {};
    if (typeof title === "string") dataToUpdate.title = title;
    if (typeof description === "string") dataToUpdate.description = description;
    if (typeof isDone === "boolean") dataToUpdate.isDone = isDone;
    if (typeof color === "string") dataToUpdate.color = color;

    if (Object.keys(dataToUpdate).length === 0) {
      throw new Error("No valid fields to update");
    }

    const result = await dbClient
      .update(todoTable)
      .set(dataToUpdate)
      .where(and(eq(todoTable.id, id), eq(todoTable.userId, userId)))
      .returning();

    console.log("✅ Updated todo:", result);
    res.json({ msg: `Update successfully`, data: result });
  } catch (err) {
    console.error("❌ PATCH /todo error:", err);
    next(err);
  }
});

// =============== 🗑️ DELETE /todo ==================
app.delete("/todo", authMiddleware, async (req, res, next) => {
  try {
    const id = req.body.id ?? "";
    const userId = (req as any).user.userId;

    console.log("🗑️ Deleting todo:", { id, userId });

    if (!id) throw new Error("Empty id");

    const results = await dbClient.query.todoTable.findMany({
      where: and(eq(todoTable.id, id), eq(todoTable.userId, userId)),
    });

    if (results.length === 0) throw new Error("Invalid id");

    await dbClient
      .delete(todoTable)
      .where(and(eq(todoTable.id, id), eq(todoTable.userId, userId)));

    console.log("✅ Deleted todo:", id);
    res.json({ msg: `Delete successfully`, data: { id } });
  } catch (err) {
    next(err);
  }
});

// =============== 🧨 DELETE ALL ==================
app.post("/todo/all", authMiddleware, async (req, res, next) => {
  try {
    const userId = (req as any).user.userId;

    console.log("🧨 Deleting ALL todos for userId:", userId);

    await dbClient.delete(todoTable).where(eq(todoTable.userId, userId));

    res.json({ msg: `Delete all todos for user successfully`, data: {} });
  } catch (err) {
    next(err);
  }
});

// =============== ⚠️ JSON Error Handler ==================
const jsonErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  debug(err.message);
  console.error("🔥 Error Handler:", err.message);
  const errorResponse = {
    message: err.message || "Internal Server Error",
    type: err.name || "Error",
    stack: err.stack,
  };
  res.status(500).send(errorResponse);
};
app.use(jsonErrorHandler);

// =============== 🚀 Start Server ==================
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  debug(`Listening on port ${PORT}: http://localhost:${PORT}`);
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
