import { randomUUID } from "node:crypto";

export function registerExchangeNotes({
  app,
  db,
  requireAdmin,
  adminOriginAllowed,
  validateExchange
}){

  let initialization;

  function ensureTable(){

    if(!initialization){

      initialization=db.execute(`
        CREATE TABLE IF NOT EXISTS admin_exchange_notes (
          id CHAR(36) PRIMARY KEY,
          request_id CHAR(36) NOT NULL,
          operator_id VARCHAR(191) NOT NULL,
          operator_email VARCHAR(255) NOT NULL,
          observation TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          INDEX idx_exchange_notes (
            request_id,created_at
          )
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `).catch(error=>{
        initialization=undefined;
        throw error;
      });

    }

    return initialization;

  }

  const route="/api/admin/trocas/requests/:id/observations";

  app.get(route,requireAdmin,async(req,res)=>{

    res.set("Cache-Control","private,no-store");

    if(!/^[0-9a-f-]{36}$/i.test(req.params.id)){
      return res.sendStatus(400);
    }

    try{

      await validateExchange(req.params.id);
      await ensureTable();

      const page=Math.max(
        1,Math.min(
          10000,parseInt(req.query.page,10)||1
        )
      );

      const [rows]=await db.execute(`
        SELECT
          id,
          observation,
          operator_email,
          created_at
        FROM admin_exchange_notes
        WHERE request_id=?
        ORDER BY created_at DESC,id DESC
        LIMIT 51 OFFSET ?
      `,[req.params.id,(page-1)*50]);

      res.json({
        entries:rows.slice(0,50),
        hasMore:rows.length>50
      });

    }catch{

      res.status(503).json({
        error:"Nao foi possivel consultar as observacoes."
      });

    }

  });

  app.post(route,requireAdmin,async(req,res)=>{

    res.set("Cache-Control","private,no-store");

    if(!adminOriginAllowed(req)){
      return res.sendStatus(403);
    }

    if(!/^[0-9a-f-]{36}$/i.test(req.params.id)){
      return res.sendStatus(400);
    }

    const observation=typeof req.body?.observation==="string"
      ?req.body.observation.trim()
      :"";

    if(!observation||observation.length>5000){

      return res.status(400).json({
        error:"Informe uma observacao de ate 5000 caracteres."
      });

    }

    try{

      await validateExchange(req.params.id);
      await ensureTable();

      const id=randomUUID();

      await db.execute(`
        INSERT INTO admin_exchange_notes (
          id,
          request_id,
          operator_id,
          operator_email,
          observation
        ) VALUES (?,?,?,?,?)
      `,[
        id,
        req.params.id,
        String(req.admin.id),
        req.admin.email,
        observation
      ]);

      res.status(201).json({
        ok:true,
        id
      });

    }catch{

      res.status(503).json({
        error:"Nao foi possivel salvar a observacao."
      });

    }

  });

}
