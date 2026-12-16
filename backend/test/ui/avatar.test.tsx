import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import Avatar, { initialsOf } from '../../components/Avatar';

afterEach(cleanup);

describe('initialsOf', () => {
  it('takes first and last initials, handles one word, empty and non-ASCII', () => {
    expect(initialsOf('Ayşe Yılmaz')).toBe('AY');
    expect(initialsOf('QA Helper Anna')).toBe('QA');
    expect(initialsOf('demo')).toBe('D');
    expect(initialsOf('')).toBe('?');
    expect(initialsOf(undefined)).toBe('?');
  });
});

describe('Avatar', () => {
  it('shows initials when there is no photo (no empty square)', () => {
    render(<Avatar name="Test Tom" />);
    expect(screen.getByRole('img', { name: 'Test Tom' }).textContent).toBe('TT');
  });

  it('falls back to initials when the photo fails to load', () => {
    const { container } = render(<Avatar name="Test Tom" src="https://res.cloudinary.com/broken.png" />);
    const img = container.querySelector('img')!;
    expect(img).toBeTruthy();
    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('img', { name: 'Test Tom' }).textContent).toBe('TT');
  });
});
