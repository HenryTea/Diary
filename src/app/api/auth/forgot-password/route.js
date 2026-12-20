import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import database from '../../../../utils/db.js';

export const runtime = 'nodejs';

export async function POST(request) {
  try {
    const { email, username, newPassword } = await request.json();

    // Validate input
    if (!email || !username || !newPassword) {
      return NextResponse.json(
        { error: 'Email, username, and new password are required' },
        { status: 400 }
      );
    }

    // Validate password length
    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters' },
        { status: 400 }
      );
    }

    // Hash the new password
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    
    const user = await database.resetUserPassword(email, username, newPasswordHash);
    if (!user) {
      return NextResponse.json(
        { error: 'No user found with this email and username combination' },
        { status: 404 }
      );
    }

    // Return success response
    return NextResponse.json({
      success: true,
      message: 'Password reset successful',
      user: {
        username: user.username,
        email: user.email
      }
    });

  } catch (error) {
    console.error('Forgot password error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
