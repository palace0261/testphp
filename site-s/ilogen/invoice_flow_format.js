'use strict';

function formatInvoiceFlowMessage(invoices) {
    const groups = new Map();
    for (const invoice of invoices) {
        const name = invoice.recipient.trim().replace(/\s+/g, ' ');
        const phone = invoice.phone.replace(/[\s()-]/g, '');
        const address = invoice.address.trim().replace(/\s+/g, ' ');
        const key = JSON.stringify([name, phone, address]);
        if (!groups.has(key)) groups.set(key, { name, numbers: [] });
        groups.get(key).numbers.push(invoice.number);
    }
    return [...groups.values()].map(group =>
        [group.name, ...group.numbers.map(number => `로젠 ${number}`)].join('\n')
    ).join('\n\n');
}

if (typeof module !== 'undefined' && module.exports) module.exports = { formatInvoiceFlowMessage };
