import { NextResponse } from 'next/server';
import https from 'https';
import { URL } from 'url';

export const maxDuration = 300;

function httpsPost(url: string, apiKey: string, body: object): Promise<string> {
    const parsed = new URL(url);
    const payload = JSON.stringify(body);

    return new Promise((resolve, reject) => {
        const agent = new https.Agent({
            keepAlive: false,
            timeout: 280_000,
        });

        const req = https.request(
            {
                hostname: parsed.hostname,
                port: parsed.port || 443,
                path: parsed.pathname + parsed.search,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Length': Buffer.byteLength(payload),
                    'Connection': 'close',
                },
                agent,
                timeout: 280_000,
            },
            (res) => {
                const chunks: Buffer[] = [];
                res.on('data', (chunk: Buffer) => chunks.push(chunk));
                res.on('end', () => {
                    const raw = Buffer.concat(chunks).toString('utf8');
                    if ((res.statusCode ?? 0) >= 400) {
                        console.error('Upstream error', res.statusCode, raw.slice(0, 300));
                        const e: any = new Error('upstream_error');
                        e.status = res.statusCode;
                        e.body = raw;
                        reject(e);
                    } else {
                        resolve(raw);
                    }
                });
                res.on('error', reject);
            }
        );

        req.on('timeout', () => req.destroy(new Error('Request timed out')));
        req.on('error', (err) => {
            console.error('https.request error:', err.message);
            reject(err);
        });

        req.write(payload);
        req.end();
    });
}

export async function POST(req: Request) {
    try {
        const { apiKey, baseUrl, body, path } = await req.json();

        if (!baseUrl) {
            return NextResponse.json({ error: 'Base URL is required' }, { status: 400 });
        }

        const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
        const p = path.startsWith('/') ? path : `/${path}`;
        const url = `${base}${p}`;

        const raw = await httpsPost(url, apiKey, body);

        let data: any;
        try {
            data = JSON.parse(raw);
        } catch {
            return NextResponse.json({ error: 'Invalid response', details: raw.slice(0, 500) }, { status: 502 });
        }

        if (data.error) {
            return NextResponse.json(
                { error: 'API Error', details: data.error?.message || JSON.stringify(data.error) },
                { status: 400 }
            );
        }

        return NextResponse.json(data);

    } catch (error: any) {
        if (error.status) {
            let details = error.body;
            try { details = JSON.parse(error.body); } catch {}
            return NextResponse.json({ error: 'API Error', details }, { status: error.status });
        }
        console.error('Proxy Error:', error?.message);
        return NextResponse.json(
            { error: 'Internal Server Error', details: `${error?.name}: ${error?.message}` },
            { status: 500 }
        );
    }
}
