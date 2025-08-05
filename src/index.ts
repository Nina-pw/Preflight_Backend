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

//Intializing the express app
const app = express();

//Middleware
app.use(morgan("dev", { immediate: false }));
app.use(helmet());
app.use(
  cors({
    origin: false, // Disable CORS
    // origin: "*", // Allow all origins
  })
);
// Extracts the entire body portion of an incoming request stream and exposes it on req.body.
app.use(express.json());
app.use("/auth", authRouter);

// ================== 🔐 Auth Middleware ====================
function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  console.log("Authorization header:", authHeader);
  if (!authHeader)
    return res.status(401).json({ message: "Missing authorization header" });

  if (!authHeader.startsWith("Bearer ")) {
    console.log("Invalid auth header format");
    return res.status(401).json({ message: "Invalid authorization header format" });
  }

  const token = authHeader.split(" ")[1];
  if (!token)
    return res.status(401).json({ message: "Invalid authorization header" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    console.log("Token payload:", payload);
    (req as any).user = payload;
    next();
  } catch (err) {
    console.log("JWT verify error:", err);
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// Query
app.get("/todo", authMiddleware, async (req, res, next) => {
  try {
    const userId = (req as any).user.userId;
    const results = await dbClient.query.todoTable.findMany({
      where: (todo, { eq }) => eq(todo.userId, userId),
    });
    res.json(results);
  } catch (err) {
    next(err);
  }
});

// Insert
app.put("/todo", authMiddleware, async (req, res, next) => {
  try {
    const title = req.body.title ?? "";
    const description = req.body.description ?? "";
    const userId = (req as any).user.userId;
    if (!title) throw new Error("Missing title");
    const result = await dbClient
      .insert(todoTable)
      .values({
        title,
        description,
        userId,
      })
      .returning({
        id: todoTable.id,
        title: todoTable.title,
        description: todoTable.description,
      });
    res.json({ msg: `Insert successfully`, data: result[0] });
  } catch (err) {
    next(err);
  }
});

// Update
// Update
app.patch("/todo", authMiddleware, async (req, res, next) => {
  try {
    const { id, title, description, isDone } = req.body;
    const userId = (req as any).user.userId;

    if (!id) throw new Error("Missing id");

    const results = await dbClient.query.todoTable.findMany({
      where: and(eq(todoTable.id, id), eq(todoTable.userId, userId)),
    });
    if (results.length === 0) throw new Error("Invalid id or not your todo");

    const dataToUpdate: any = {};
    if (typeof title === "string") dataToUpdate.title = title;
    if (typeof description === "string") dataToUpdate.description = description;
    if (typeof isDone === "boolean") dataToUpdate.isDone = isDone;

    if (Object.keys(dataToUpdate).length === 0) {
      throw new Error("No valid fields to update");
    }

    const result = await dbClient
      .update(todoTable)
      .set(dataToUpdate)
      .where(and(eq(todoTable.id, id), eq(todoTable.userId, userId)))
      .returning();

    res.json({ msg: `Update successfully`, data: result });
  } catch (err) {
    console.error("❌ PATCH /todo error:", err);
    next(err);
  }
});

// Delete
app.delete("/todo", authMiddleware, async (req, res, next) => {
  try {
    const id = req.body.id ?? "";
    const userId = (req as any).user.userId;
    if (!id) throw new Error("Empty id");

    const results = await dbClient.query.todoTable.findMany({
      where: and(eq(todoTable.id, id), eq(todoTable.userId, userId)),
    });
    if (results.length === 0) throw new Error("Invalid id");

    await dbClient
      .delete(todoTable)
      .where(and(eq(todoTable.id, id), eq(todoTable.userId, userId)));

    res.json({ msg: `Delete successfully`, data: { id } });
  } catch (err) {
    next(err);
  }
});

app.post("/todo/all", authMiddleware, async (req, res, next) => {
  try {
    const userId = (req as any).user.userId;
    await dbClient.delete(todoTable).where(eq(todoTable.userId, userId));
    res.json({ msg: `Delete all todos for user successfully`, data: {} });
  } catch (err) {
    next(err);
  }
});

// JSON Error Middleware
const jsonErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  debug(err.message);
  const errorResponse = {
    message: err.message || "Internal Server Error",
    type: err.name || "Error",
    stack: err.stack,
  };
  res.status(500).send(errorResponse);
};
app.use(jsonErrorHandler);

// Running app
const PORT = process.env.PORT || 3000;
// * Running app
app.listen(PORT, async () => {
  debug(`Listening on port ${PORT}: http://localhost:${PORT}`);
});
