import dotenv from "dotenv";

dotenv.config({
  path: "/etc/site-avance-modas/backend.env"
});

export const config = {
  host:
    process.env.HOST ||
    "127.0.0.1",

  port:
    Number(
      process.env.PORT ||
      8118
    ),

  db: {
    host:
      process.env.DB_HOST ||
      "127.0.0.1",

    port:
      Number(
        process.env.DB_PORT ||
        3306
      ),

    name:
      process.env.DB_NAME,

    user:
      process.env.DB_USER,

    password:
      process.env.DB_PASSWORD
  },

  jwtSecret:
    process.env.JWT_SECRET,

  uploadDir:
    process.env.UPLOAD_DIR
};
