// reporters/summary-reporter.js
class SummaryReporter {
    constructor() {
        this.pass = 0;
        this.fail = 0;
        this.block = 0;
        this.details = [];
    }

    onTestEnd(test, result) {
        let statusLabel = 'Block';

        if (result.status === 'passed') {
            this.pass++;
            statusLabel = 'Pass';
        } else if (result.status === 'skipped') {
            this.block++;
            statusLabel = 'Block';
        } else {
            // failed, timedOut, interrupted
            this.fail++;
            statusLabel = 'Fail';
        }

        this.details.push({ title: test.title, status: statusLabel });
        console.log(`[${statusLabel.padEnd(5)}] ${test.title}`);
    }

    onEnd() {
        const total = this.pass + this.fail + this.block;
        const rate = total > 0 ? ((this.pass / total) * 100).toFixed(1) : '0.0';

        console.log('\n==============================');
        console.log(`성공 : ${this.pass}건`);
        console.log(`실패 : ${this.fail}건`);
        console.log(`블락 : ${this.block}건`);
        console.log('');
        console.log(`전체 테스트 성공 ${rate}%`);
        console.log('==============================\n');
    }
}

module.exports = SummaryReporter;