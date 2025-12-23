# Privacy Policy for License Reaper

**Last Updated: 2025-12-23**

## 1. Information Collection and Use
License Reaper ("the App") is built on the Atlassian Forge platform. The App operates strictly within your Atlassian Cloud instance.

- **We do not transmit your data externally.**
- **We do not store your data on our own servers.**
- All data processing (checking user activity, modifying group membership) occurs within Atlassian's secure infrastructure.

## 2. Data Storage
The App may use Atlassian Forge's hosted storage API (`@forge/api` storage) to persist configuration settings (such as the whitelist of users) and simple statistics (such as the number of users removed). This data is stored securely by Atlassian and is associated with your specific installation.

## 3. Permissions
The App requires the following permissions to function:
- `read:jira-user`: To identify inactive users.
- `write:group:jira`: To remove inactive users from licensing groups.
- `write:jira-work`: To send warning notifications via Jira issues.

## 4. Contact Us
If you have questions about this Privacy Policy, please contact us via the Atlassian Marketplace support link.
