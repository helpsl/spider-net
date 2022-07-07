import './UserCard.scss';

export default function UserCard(props: { imgSrc: string, name: string; title: string; description: string; email: string; }) {
  return <div className="card">
    <img className="avatar" src={props.imgSrc} alt={`${props.title}, ${props.name}`} />
    <div className="container">
      <h2>{props.name}</h2>
      <p className="title">{props.title}</p>
      <p>{props.description}</p>
      <p className="email">{props.email}</p>
      <p><button className="button">Contact</button></p>
    </div>
  </div>;
}
