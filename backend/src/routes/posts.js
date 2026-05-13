import express from 'express';

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({
    ok: true,
    source: 'posts-router',
    message: 'Posts are currently handled through Supabase client calls.'
  });
});

export default router;
