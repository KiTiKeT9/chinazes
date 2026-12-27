// Compile the Windows setup window using the .NET Framework shipped with Windows.
const path = require('node:path');
const { execFileSync } = require('node:child_process');

module.exports = async function buildInstaller({ electronPlatformName, packager }) {
  if (electronPlatformName !== 'win32') return;
  const framework = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const cwd = path.join(__dirname, '../build/chez');
  const icon = await packager?.getIconPath();
  execFileSync(path.join(framework, 'csc.exe'), [
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/out:Chinazes.Setup.exe', '/resource:banner.png,banner', '/resource:Setup.xaml,layout',
    ...(icon ? ['/win32icon:' + icon] : []),
    '/reference:System.Xaml.dll', '/reference:System.Windows.Forms.dll',
    ...['WindowsBase','PresentationCore','PresentationFramework'].map(name =>
      '/reference:' + path.join(framework, 'WPF', name + '.dll')),
    'Setup.cs'
  ], {cwd, stdio: 'inherit', windowsHide: true});
};

if (require.main === module) module.exports({ electronPlatformName: 'win32' });
