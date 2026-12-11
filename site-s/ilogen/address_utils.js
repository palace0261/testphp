'use strict';

function hasBuildingOrUnit(detail) {
    return /\d+\s*(?:동|호)/.test(detail);
}

module.exports = { hasBuildingOrUnit };
