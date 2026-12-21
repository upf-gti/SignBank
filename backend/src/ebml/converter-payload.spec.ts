import { applySuggestions, buildConverterSegment, phonologyCodes } from './converter-payload';

describe('converter payload', () => {
  const casa = {
    handedness: 'TWO_S',
    dominantConfiguration: 'CONF_12',
    nonDominantConfiguration: null,
    dominantRelationBetweenArticulators: 'FRONT',
    nonDominantRelationBetweenArticulators: null,
    configurationChanges: 'EMPTY',
    location: 'NEUTRAL_SPACE',
    movementRelatedOrientation: 'EMPTY',
    orientationRelatedToLocation: 'EMPTY',
    orientationChange: 'EMPTY',
    contactType: 'FINAL',
    movementType: 'STRAIGHT',
    movementDirection: 'CONTRALATERAL',
    repeatedMovement: true,
    vocalization: '',
    nonManualComponent: '',
  };

  it('sends each code in the wording the converter reads', () => {
    const { segment, warnings } = buildConverterSegment('vd1', 'CASA', casa);

    expect(segment).toEqual({
      videoDataId: 'vd1',
      gloss: 'CASA',
      hands_number: '2s',
      config_id: '5 (5)',
      config_change: '',
      articulators_relation: 'Davant',
      location: 'Espai neutre',
      relative_orientation_movement: '',
      palm_orientation: '',
      orientation_change: '',
      contact_type: 'Final',
      movement: 'Recte',
      movement_direction: 'Contralateral',
      movement_repetition: true,
      vocalization: '',
      non_manual: '',
    });
    expect(warnings).toEqual([]);
  });

  it('joins the dominant and non-dominant hand values with a slash', () => {
    const { segment } = buildConverterSegment('vd1', 'X', {
      ...casa,
      nonDominantConfiguration: 'CONF_10',
      nonDominantRelationBetweenArticulators: 'BACK',
    });

    expect(segment.config_id).toBe('5 (5) / 4 (4)');
    expect(segment.articulators_relation).toBe('Davant / Darrere');
  });

  it('reports a code with no converter wording instead of guessing one', () => {
    const { segment, warnings } = buildConverterSegment('vd1', 'X', { ...casa, location: 'NOT_A_CODE' });

    expect(segment.location).toBe('');
    expect(warnings).toEqual(['location: no converter wording for code NOT_A_CODE']);
  });

  it('reads codes, repetition and free text from a loaded phonology record', () => {
    const codes = phonologyCodes({
      handedness: { code: 'ONE' },
      location: { code: 'NEUTRAL_SPACE' },
      dominantConfiguration: null,
      repeatedMovement: true,
      vocalization: 'pa',
      nonManualComponent: 'celles aixecades',
    });

    expect(codes).toMatchObject({
      handedness: 'ONE',
      location: 'NEUTRAL_SPACE',
      dominantConfiguration: null,
      repeatedMovement: true,
      vocalization: 'pa',
      nonManualComponent: 'celles aixecades',
    });
  });

  it('applies only the reviews that suggest a value', () => {
    const codes = applySuggestions(casa, [
      { field: 'location', suggestion: { code: 'WEAK_HAND_PALM' } },
      { field: 'contactType', suggestion: null },
    ]);

    expect(codes.location).toBe('WEAK_HAND_PALM');
    expect(codes.contactType).toBe('FINAL');
    expect(casa.location).toBe('NEUTRAL_SPACE');
  });
});
