import { Router } from "express";
import { dbClient } from "@db/client.js";
import { userTable } from "@db/schema.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";

const authRouter = Router();
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("Missing JWT_SECRET in .env");

authRouter.post("/register", async (req, res, next) => {
  try {
    const { email, password, firstName, lastName } = req.body;


    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof firstName !== "string" ||
      typeof lastName !== "string"
    ) {
      return res.status(400).json({ error: "Invalid input type" });
    }


    const users = await dbClient.select().from(userTable).where(eq(userTable.email, email));
    if (users.length > 0) return res.status(400).json({ error: "Email already registered" });

    const hashedPassword = await bcrypt.hash(password, 10);

    await dbClient.insert(userTable).values({
      email,
      passwordHash: hashedPassword,
      firstName,
      lastName,
    });


    res.status(201).json({ message: "User registered successfully" });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Invalid input type" });
    }

    const users = await dbClient.select().from(userTable).where(eq(userTable.email, email));
    if (users.length === 0) return res.status(400).json({ error: "Invalid credentials" });

    const user = users[0];
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) return res.status(400).json({ error: "Invalid credentials" });

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.json({ token });
  } catch (err) {
    next(err);
  }
});

export { authRouter };
