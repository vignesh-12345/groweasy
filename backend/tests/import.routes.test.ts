import request from 'supertest';
import { createApp } from '../src/app';

const app = createApp();

const SAMPLE_CSV = 'Name,Email,Phone\nJohn,john@x.com,\nJane,,9876543210\nGhost,,\n';

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('unknown routes', () => {
  it('returns a 404 JSON error', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });
});

describe('POST /api/import/upload', () => {
  it('rejects a request with no file attached', async () => {
    const res = await request(app).post('/api/import/upload');
    expect(res.status).toBe(400);
  });

  it('rejects an unsupported binary file type', async () => {
    const res = await request(app)
      .post('/api/import/upload')
      .attach('file', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'image.png',
        contentType: 'image/png',
      });
    expect(res.status).toBe(400);
  });

  it('accepts a valid CSV and returns job metadata + a preview', async () => {
    const res = await request(app)
      .post('/api/import/upload')
      .attach('file', Buffer.from(SAMPLE_CSV), { filename: 'leads.csv', contentType: 'text/csv' });

    expect(res.status).toBe(201);
    expect(res.body.jobId).toBeDefined();
    expect(res.body.totalRows).toBe(3);
    expect(res.body.columns).toEqual(['Name', 'Email', 'Phone']);
    expect(res.body.preview).toHaveLength(3);
  });

  it('rejects a CSV with only a header row with a clear error message', async () => {
    const res = await request(app)
      .post('/api/import/upload')
      .attach('file', Buffer.from('Name,Email\n'), { filename: 'empty.csv', contentType: 'text/csv' });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no lead data/i);
  });
});

describe('GET /api/import/:jobId', () => {
  it('404s for an unknown job id', async () => {
    const res = await request(app).get('/api/import/does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/import/:jobId/process (full pipeline via mock provider)', () => {
  it('uploads then processes a CSV end-to-end and returns a structured summary', async () => {
    const uploadRes = await request(app)
      .post('/api/import/upload')
      .attach('file', Buffer.from(SAMPLE_CSV), { filename: 'leads.csv', contentType: 'text/csv' });

    const { jobId } = uploadRes.body;

    const processRes = await request(app).post(`/api/import/${jobId}/process`);
    expect(processRes.status).toBe(200);
    expect(processRes.body.totalRows).toBe(3);
    expect(processRes.body.totalImported).toBe(2);
    expect(processRes.body.totalSkipped).toBe(1);
    expect(processRes.body.records).toHaveLength(2);
    expect(processRes.body.skippedRecords).toHaveLength(1);

    // A second call should return the same cached summary rather than re-running the AI pipeline.
    const secondRes = await request(app).post(`/api/import/${jobId}/process`);
    expect(secondRes.status).toBe(200);
    expect(secondRes.body.totalImported).toBe(2);

    // And the plain status endpoint should now report it as completed with the summary attached.
    const statusRes = await request(app).get(`/api/import/${jobId}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.status).toBe('completed');
    expect(statusRes.body.summary.totalImported).toBe(2);
  });

  it('404s when processing a job id that does not exist', async () => {
    const res = await request(app).post('/api/import/does-not-exist/process');
    expect(res.status).toBe(404);
  });
});
