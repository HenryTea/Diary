import { NextResponse } from 'next/server';
import database, { databaseType } from '../../../utils/db.js';

export const runtime = 'nodejs';

export async function GET() {
  const startTime = Date.now();
  
  try {
    // Test the active database
    const dbStart = Date.now();
    const healthCheck = await database.healthCheck();
    const dbTime = Date.now() - dbStart;
    
    const totalTime = Date.now() - startTime;
    const healthy = healthCheck.status === 'healthy';
    
    return NextResponse.json({
      status: healthy ? 'healthy' : 'unhealthy',
      database: {
        healthy,
        responseTime: `${dbTime}ms`,
        type: databaseType,
        tables: healthCheck.tables
      },
      vercel: {
        region: process.env.VERCEL_REGION || 'unknown',
        totalResponseTime: `${totalTime}ms`
      },
      environment: {
        nodeEnv: process.env.NODE_ENV,
        databaseType
      },
      timestamp: new Date().toISOString()
    }, { status: healthy ? 200 : 503 });
    
  } catch (error) {
    const totalTime = Date.now() - startTime;
    
    return NextResponse.json({
      status: 'unhealthy',
      error: error.message,
      totalResponseTime: `${totalTime}ms`,
      timestamp: new Date().toISOString()
    }, { status: 500 });
  }
}
