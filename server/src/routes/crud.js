import { Router } from 'express';
import { HttpError, asyncHandler, isObjectId, pick } from '../utils/errors.js';

/**
 * Small CRUD router factory for the admin master data (offices, departments, services, counters, staff).
 * "Delete" deactivates a record instead of removing it, so historical tokens and reports stay intact.
 */
export function crudRouter({ Model, fields, filters = [], populate = '', sort = { createdAt: -1 }, prepare, afterWrite, scope = {} }) {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const query = {};
      for (const f of filters) {
        const v = req.query[f];
        if (v === undefined || v === '') continue;
        if (typeof v !== 'string' || !isObjectId(v)) throw new HttpError(400, `Invalid filter: ${f}`);
        query[f] = v;
      }
      res.json(await Model.find({ $and: [scope, query] }).populate(populate).sort(sort).lean());
    })
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      let data = pick(req.body, fields);
      if (prepare) data = await prepare(data, req.body, null);
      const doc = await Model.create(data);
      if (afterWrite) await afterWrite(doc);
      res.status(201).json(await Model.findById(doc._id).populate(populate).lean());
    })
  );

  router.put(
    '/:id',
    asyncHandler(async (req, res) => {
      if (!isObjectId(req.params.id)) throw new HttpError(400, 'Invalid id.');
      const doc = await Model.findOne({ $and: [scope, { _id: req.params.id }] });
      if (!doc) throw new HttpError(404, 'Record not found.');
      let data = pick(req.body, fields);
      if (prepare) data = await prepare(data, req.body, doc);
      doc.set(data);
      await doc.save();
      if (afterWrite) await afterWrite(doc);
      res.json(await Model.findById(doc._id).populate(populate).lean());
    })
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      if (!isObjectId(req.params.id)) throw new HttpError(400, 'Invalid id.');
      const doc = await Model.findOne({ $and: [scope, { _id: req.params.id }] });
      if (!doc) throw new HttpError(404, 'Record not found.');
      doc.active = false;
      await doc.save();
      if (afterWrite) await afterWrite(doc);
      res.json({ ok: true });
    })
  );

  return router;
}