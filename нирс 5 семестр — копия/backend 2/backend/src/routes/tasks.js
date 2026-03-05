import { Router } from 'express';
import { z } from 'zod';
import { db } from '../services/db.js';
import { verifyAccess } from '../middleware/auth.js';

export const router = Router();
router.use(verifyAccess);

// схемы для body/params
const Id = z.coerce.number().int().positive();
const PostTask = z.object({
  title: z.string().min(1),
  description: z.string().default(''),
  deadline: z.coerce.date(),
  priority: z.enum(['low','medium','high']),
  importance: z.number().int().min(1).max(10),
  complexity: z.number().int().min(1).max(10),
  assigneeId: z.number().int().positive().nullable().optional(),
  teamId: z.number().int().positive().nullable().optional(),
  status: z.enum(['new','in_progress','done','canceled']).default('new')
});
const PatchTask = PostTask.partial();

// RBAC WHERE с базовым индексом
function whereByRole(user, base = 1){
  if (user.role === 'admin') return { sql:'TRUE', params:[] };
  if (user.role === 'manager') {
    return {
      sql:`EXISTS (
             SELECT 1 FROM team_members tm
             WHERE tm.team_id = t.team_id AND tm.user_id=$${base} AND tm.role_in_team='manager'
           )`,
      params:[user.sub]
    };
  }
  return { sql:`t.assignee_id = $${base} OR t.created_by = $${base}`, params:[user.sub] };
}

// LIST (без Zod для query)
router.get('/', async (req,res)=>{
  const q = req.query || {};
  const limit  = Math.min(Math.max(parseInt(q.limit ?? '50', 10) || 50, 1), 200);
  const offset = Math.max(parseInt(q.offset ?? '0', 10) || 0, 0);

  const w = whereByRole(req.user, 1);
  const p = [...w.params];
  const cond = [`(${w.sql})`];

  if (q.status){ p.push(String(q.status)); cond.push(`t.status=$${p.length}`); }
  if (q.assigneeId){ p.push(Number(q.assigneeId)); cond.push(`t.assignee_id=$${p.length}`); }
  if (q.teamId){ p.push(Number(q.teamId)); cond.push(`t.team_id=$${p.length}`); }
  if (String(q.urgent).toLowerCase()==='true'){ cond.push(`t.deadline <= now() + interval '2 days'`); }
  if (String(q.important).toLowerCase()==='true'){ cond.push(`t.importance >= 8`); }
  if (String(q.hard).toLowerCase()==='true'){ cond.push(`t.complexity >= 8`); }
  if (q.q){
    p.push(`%${q.q}%`, `%${q.q}%`);
    cond.push(`(t.title ILIKE $${p.length-1} OR t.description ILIKE $${p.length})`);
  }

  const { rows } = await db.query(
    `SELECT t.*
     FROM tasks t
     WHERE ${cond.join(' AND ')}
     ORDER BY t.id DESC
     LIMIT $${p.length+1} OFFSET $${p.length+2}`,
    [...p, limit, offset]
  );
  res.json(rows);
});

// CREATE
router.post('/', async (req,res)=>{
  const parsed = PostTask.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error:'bad_request' });

  const body = parsed.data;
  if (new Date(body.deadline) < new Date()) return res.status(422).json({ error:'deadline_past' });
  if (req.user.role === 'manager' && !body.teamId) return res.status(422).json({ error:'team_required_for_manager' });
  if (req.user.role === 'user' && body.teamId) return res.status(403).json({ error:'forbidden_team_set' });

  const p = [
    body.title, body.description, body.deadline,
    body.priority, body.importance, body.complexity,
    body.assigneeId ?? null, body.teamId ?? null,
    body.status, req.user.sub
  ];

  try{
    const { rows:[t] } = await db.query(
      `INSERT INTO tasks(title,description,deadline,priority,importance,complexity,
                         assignee_id,team_id,status,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING *`, p);
    req.app.get('io')?.emit('task.created', t);
    res.status(201).json(t);
  }catch(err){
    if (err.code === '23514') return res.status(422).json({ error:'assignee_not_in_team' });
    throw err;
  }
});

// UPDATE
router.patch('/:id', async (req,res)=>{
  const idParsed = Id.safeParse(req.params.id);
  if (!idParsed.success) return res.status(400).json({ error:'bad_request' });

  const bodyParsed = PatchTask.safeParse(req.body);
  if (!bodyParsed.success) return res.status(400).json({ error:'bad_request' });

  const updates = [];
  const p = [];
  for (const [k,v] of Object.entries(bodyParsed.data)){
    const map = { assigneeId:'assignee_id', teamId:'team_id' };
    const col = map[k] || k;
    updates.push(`${col} = $${p.length+1}`);
    p.push(v);
  }
  if (!updates.length) return res.status(400).json({ error:'empty_patch' });

  const idIdx = p.length + 1;
  const w = whereByRole(req.user, idIdx + 1);

  try{
    const { rows:[t] } = await db.query(
      `UPDATE tasks t
       SET ${updates.join(', ')}, updated_at = now()
       WHERE t.id = $${idIdx} AND (${w.sql})
       RETURNING *`,
      [...p, idParsed.data, ...w.params]
    );
    if (!t) return res.status(404).json({ error:'not_found' });
    req.app.get('io')?.emit('task.updated', t);
    res.json(t);
  }catch(err){
    if (err.code === '23514') return res.status(422).json({ error:'assignee_not_in_team' });
    throw err;
  }
});

// DELETE
router.delete('/:id', async (req,res)=>{
  const idParsed = Id.safeParse(req.params.id);
  if (!idParsed.success) return res.status(400).json({ error:'bad_request' });

  const w = whereByRole(req.user, 2);
  const { rowCount } = await db.query(
    `DELETE FROM tasks t
     WHERE t.id=$1 AND (${w.sql})`,
    [idParsed.data, ...w.params]
  );
  if (!rowCount) return res.status(404).json({ error:'not_found' });
  req.app.get('io')?.emit('task.deleted', { id: Number(idParsed.data) });
  res.status(204).end();
});
