import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RetroTrip, type BookRetrospective, type ChapterSummary } from '@bookbinder/shared';
import { RetroChapters, RetroPicker, type RetroPickerValue } from './Retrospective.tsx';

const people = [
  { id: 'k1', name: 'Alice' },
  { id: 'k2', name: 'Bob' },
  { id: 's1', name: 'Mamie' },
];

const value = (extra: Partial<RetroPickerValue> = {}): RetroPickerValue => ({
  year: 2026,
  keyIds: [],
  secondaryIds: [],
  tripScenery: true,
  grouping: 'season',
  ...extra,
});

describe('RetroPicker (R1 wizard step)', () => {
  const now = new Date('2026-12-08T10:00:00Z');

  it('picks the year', () => {
    const onChange = vi.fn();
    render(<RetroPicker people={people} value={value()} onChange={onChange} now={now} />);
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '2024' } });
    expect(onChange).toHaveBeenCalledWith(value({ year: 2024 }));
  });

  it('toggles key people', () => {
    const onChange = vi.fn();
    render(<RetroPicker people={people} value={value({ keyIds: ['k1'] })} onChange={onChange} now={now} />);
    const keys = screen.getByRole('group', { name: 'Key people' });
    expect(within(keys).getByRole('checkbox', { name: 'Alice' })).toBeChecked();
    fireEvent.click(within(keys).getByRole('checkbox', { name: 'Bob' }));
    expect(onChange).toHaveBeenCalledWith(value({ keyIds: ['k1', 'k2'] }));
    fireEvent.click(within(keys).getByRole('checkbox', { name: 'Alice' }));
    expect(onChange).toHaveBeenLastCalledWith(value({ keyIds: [] }));
  });

  it('a key person cannot also be secondary', () => {
    const onChange = vi.fn();
    render(<RetroPicker people={people} value={value({ keyIds: ['k1'] })} onChange={onChange} now={now} />);
    const secondary = screen.getByRole('group', { name: 'Also in the book' });
    expect(within(secondary).getByRole('checkbox', { name: 'Alice' })).toBeDisabled();
    fireEvent.click(within(secondary).getByRole('checkbox', { name: 'Mamie' }));
    expect(onChange).toHaveBeenCalledWith(value({ keyIds: ['k1'], secondaryIds: ['s1'] }));
  });

  it('making a secondary person key moves them out of the secondary list', () => {
    const onChange = vi.fn();
    render(<RetroPicker people={people} value={value({ secondaryIds: ['s1'] })} onChange={onChange} now={now} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Key people' })).getByRole('checkbox', { name: 'Mamie' }));
    expect(onChange).toHaveBeenCalledWith(value({ keyIds: ['s1'], secondaryIds: [] }));
  });

  it('sets trip scenery and the home grouping', () => {
    const onChange = vi.fn();
    render(<RetroPicker people={people} value={value()} onChange={onChange} now={now} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Landscapes from trips/ }));
    expect(onChange).toHaveBeenCalledWith(value({ tripScenery: false }));
    fireEvent.click(screen.getByRole('radio', { name: 'By month' }));
    expect(onChange).toHaveBeenLastCalledWith(value({ grouping: 'month' }));
  });
});

const LIS = '2026-05-10_2026-05-14';
const ROM = '2026-08-08_2026-08-12';
const SMALL = '2026-10-03_2026-10-03';

function retro(): BookRetrospective {
  return {
    home: { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200, source: 'auto' },
    homeGrouping: 'season',
    trips: [
      RetroTrip.parse({ id: LIS, start: '2026-05-10', end: '2026-05-14', title: 'Voyage à Lisbonne', country: 'Portugal' }),
      RetroTrip.parse({ id: ROM, start: '2026-08-08', end: '2026-08-12', title: 'Voyage à Rome', included: false, includedSource: 'user' }),
      RetroTrip.parse({ id: SMALL, start: '2026-10-03', end: '2026-10-03', title: 'Voyage à Caen' }),
    ],
    homeTitles: {},
  };
}

const chapters: ChapterSummary[] = [
  { id: 'home_2026-spring', title: 'Printemps', subtitle: '', total: 40, picked: 20, kind: 'home', titleSource: 'auto' },
  { id: `trip_${LIS}`, title: 'Voyage à Lisbonne', subtitle: '10–14 mai 2026 · Portugal', total: 20, picked: 12, kind: 'trip', tripId: LIS, titleSource: 'auto' },
  { id: 'home_2026-autumn', title: 'Automne', subtitle: '', total: 30, picked: 15, kind: 'home', titleSource: 'auto', folded: [{ tripId: SMALL, title: 'Voyage à Caen', reason: 'small' }] },
];

describe('RetroChapters (R1 review panel)', () => {
  it('shows the home and every trip, folded ones with where they went', () => {
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={vi.fn()} />);
    expect(screen.getByText(/Home: Springfield/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Voyage à Lisbonne')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Voyage à Rome')).toBeInTheDocument();
    expect(screen.getByText(/In “Automne”: too few photos/)).toBeInTheDocument();
  });

  it('renames a trip on blur, without a new fetch', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    const input = screen.getByLabelText('Title of Voyage à Lisbonne');
    fireEvent.change(input, { target: { value: 'Portugal en famille' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    const [next, refetch] = onChange.mock.calls[0]!;
    expect(next.trips[0]).toMatchObject({ title: 'Portugal en famille', titleSource: 'user' });
    expect(refetch).toBe(false);
  });

  it('an unchanged title on blur is not an edit', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    fireEvent.blur(screen.getByLabelText('Title of Voyage à Lisbonne'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('includes an excluded trip and asks for a new fetch', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Include Voyage à Rome' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    const [next, refetch] = onChange.mock.calls[0]!;
    expect(next.trips[1]).toMatchObject({ included: true, includedSource: 'user' });
    expect(refetch).toBe(true);
  });

  it('moves trip dates; reversed dates are refused with a message', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    const end = screen.getByLabelText('End of Voyage à Lisbonne');
    fireEvent.change(end, { target: { value: '2026-05-16' } });
    fireEvent.blur(end);
    expect(onChange.mock.calls[0]![0].trips[0]).toMatchObject({ end: '2026-05-16', datesSource: 'user' });
    expect(onChange.mock.calls[0]![1]).toBe(true);

    const start = screen.getByLabelText('Start of Voyage à Lisbonne');
    fireEvent.change(start, { target: { value: '2026-06-01' } });
    fireEvent.blur(start);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(/before/);
  });

  it('renames a home chapter', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    const input = screen.getByLabelText('Title of Printemps');
    fireEvent.change(input, { target: { value: 'Printemps à Springfield' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls[0]![0].homeTitles).toEqual({ 'home_2026-spring': 'Printemps à Springfield' });
    expect(onChange.mock.calls[0]![1]).toBe(false);
  });

  it('switches between seasons and months', () => {
    const onChange = vi.fn();
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'By month' }));
    expect(onChange.mock.calls[0]![0].homeGrouping).toBe('month');
    expect(onChange.mock.calls[0]![1]).toBe(false);
  });

  it('picks another home among the gathered places, which re-gathers', () => {
    const onChange = vi.fn();
    const options = [
      { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200 },
      { lat: 38.72, lon: -9.14, label: 'Lisbonne', country: 'Portugal', days: 9 },
    ];
    render(<RetroChapters retrospective={{ ...retro(), homeOptions: options }} chapters={chapters} onChange={onChange} />);
    const select = screen.getByLabelText('Home');
    expect(select).toHaveDisplayValue(/Springfield/);
    expect(screen.queryByRole('option', { name: /Detect automatically/ })).toBeNull();
    fireEvent.change(select, { target: { value: '1' } });
    const [next, refetch] = onChange.mock.calls[0]!;
    expect(next.home).toEqual({ ...options[1], source: 'user' });
    expect(refetch).toBe(true);
  });

  it('offers to detect the home again once the user picked one', () => {
    const onChange = vi.fn();
    const lisbon = { lat: 38.72, lon: -9.14, label: 'Lisbonne', country: 'Portugal', days: 9 };
    const r = { ...retro(), home: { ...lisbon, source: 'user' as const }, homeOptions: [{ lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200 }, lisbon] };
    render(<RetroChapters retrospective={r} chapters={chapters} onChange={onChange} />);
    expect(screen.getByLabelText('Home')).toHaveDisplayValue(/Lisbonne/);
    fireEvent.change(screen.getByLabelText('Home'), { target: { value: 'auto' } });
    const [next, refetch] = onChange.mock.calls[0]!;
    expect(next.home).toMatchObject({ label: 'Lisbonne', source: 'auto' });
    expect(refetch).toBe(true);
  });

  it('lists event chapters to rename, and turns them off', () => {
    const onChange = vi.fn();
    const withEvent: ChapterSummary[] = [...chapters, { id: 'event_christmas_2026', title: 'Noël', subtitle: '24–25 décembre 2026', total: 14, picked: 8, kind: 'event', event: 'christmas', titleSource: 'auto' }];
    render(<RetroChapters retrospective={retro()} chapters={withEvent} onChange={onChange} />);
    const input = screen.getByLabelText('Title of Noël');
    fireEvent.change(input, { target: { value: 'Réveillon' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls[0]![0].homeTitles).toEqual({ event_christmas_2026: 'Réveillon' });
    expect(onChange.mock.calls[0]![1]).toBe(false);
    const toggle = screen.getByRole('checkbox', { name: /birthdays, Christmas and busy days/ });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(onChange.mock.calls[1]![0].eventChapters).toBe(false);
    expect(onChange.mock.calls[1]![1]).toBe(false);
  });

  it('says when no event was found', () => {
    render(<RetroChapters retrospective={retro()} chapters={chapters} onChange={vi.fn()} />);
    expect(screen.getByText(/No birthday, Christmas or busy day/)).toBeInTheDocument();
  });
});
